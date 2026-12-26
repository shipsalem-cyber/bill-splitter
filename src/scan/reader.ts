import type { PSM, Worker } from 'tesseract.js';
import { prepareImage } from './image';
import type { Cents } from '../types';
import { addsUp, betterScan, parseReceiptLines, type OcrLine, type ScanResult } from './parse';

export { NotAnImageError } from './image';
export class ReaderUnavailableError extends Error {}

export interface TotalScan {
  totalCents: Cents | null;
  /** The items add up to it, or two different readings agree on it */
  sure: boolean;
}

/** The one place that knows how receipts are read, so another reader can replace this one. */
export interface ReceiptReader {
  read(file: Blob, onProgress: (fraction: number) => void): Promise<TotalScan>;
  close(): Promise<void>;
}

async function recognize(worker: Worker, canvas: HTMLCanvasElement, mode: `${PSM}`): Promise<ScanResult> {
  await worker.setParameters({ tessedit_pageseg_mode: mode as PSM });
  const { data } = await worker.recognize(canvas, {}, { blocks: true });
  canvas.width = canvas.height = 0; // frees the memory now, which matters on phones
  const lines: OcrLine[] = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.map((l) => ({ text: l.text, confidence: l.confidence }))));
  return parseReceiptLines(lines);
}

/** Reads again, in another way each time, until the items or a second reading confirm the total. A failing repeat never loses what was read. */
export async function readTotal(readings: (() => Promise<ScanResult>)[]): Promise<TotalScan> {
  const done: ScanResult[] = [];
  for (const [i, read] of readings.entries()) {
    let scan: ScanResult;
    try {
      scan = await read();
    } catch (e) {
      if (i === 0) throw e;
      break;
    }
    const total = scan.printedTotalCents;
    const agrees = total !== null && !scan.maybeSubtotal && done.some((d) => !d.maybeSubtotal && d.printedTotalCents === total);
    if (addsUp(scan) || agrees) return { totalCents: total, sure: true };
    done.push(scan);
  }
  const best = done.reduce(betterScan);
  const ranked = [best, ...done].filter((d) => d.printedTotalCents !== null);
  return { totalCents: (ranked.find((d) => !d.maybeSubtotal) ?? ranked[0])?.printedTotalCents ?? null, sure: false };
}

/** Thai comes first: the other order puts spaces inside Thai words. English reads just as well either way. */
const LANGUAGES = ['tha', 'eng'];

/** Tesseract page modes. The first keeps a name and its price on one line even with a wide gap between them. */
const ONE_BLOCK = '6';
/** Finds nothing on some photos, but copes with printed forms that mix large and small text. */
const MIXED_SIZES = '4';

/** Reads receipts on this device with Tesseract. All its files come from our own site. */
export function createDeviceReader(languages = LANGUAGES): ReceiptReader {
  let starting: Promise<Worker> | null = null;
  let report: (fraction: number) => void = () => {};

  async function start(): Promise<Worker> {
    const { createWorker, OEM } = await import('tesseract.js');
    const files = new URL('ocr', document.baseURI).href;
    // Tesseract never settles when a language file fails, so fetch those first and also listen for its errors.
    await Promise.all(languages.map(async (name) => {
      const file = await fetch(`${files}/${name}.traineddata.gz`);
      if (!file.ok) throw new Error('The language files could not be downloaded');
      await file.arrayBuffer();
    }));
    let fail!: (e: unknown) => void;
    const failed = new Promise<never>((_, reject) => { fail = reject; });
    failed.catch(() => {});
    return Promise.race([failed, createWorker(languages.join('+'), OEM.LSTM_ONLY, {
      workerPath: `${files}/worker.min.js`,
      corePath: files,
      langPath: files,
      workerBlobURL: false,
      cacheMethod: 'none',
      logger: (m) => { if (m.status === 'recognizing text') report(m.progress); },
      errorHandler: fail,
    })]);
  }

  return {
    async read(file, onProgress) {
      onProgress(0);
      const canvas = await prepareImage(file);
      starting ??= start();
      let worker: Worker;
      try {
        worker = await starting;
      } catch {
        starting = null;
        throw new ReaderUnavailableError();
      }
      const part = (n: number) => { report = (p) => onProgress((n + p) / 3); };
      // Enlarging helps small letters and hurts large ones, so the first two readings use different sizes.
      return readTotal([
        () => { part(0); return recognize(worker, canvas, ONE_BLOCK); },
        async () => { part(1); return recognize(worker, await prepareImage(file, { enlarge: true, removeShadows: true }), ONE_BLOCK); },
        async () => { part(2); return recognize(worker, await prepareImage(file), MIXED_SIZES); },
      ]);
    },
    async close() {
      const worker = await starting?.catch(() => null);
      starting = null;
      await worker?.terminate();
    },
  };
}
