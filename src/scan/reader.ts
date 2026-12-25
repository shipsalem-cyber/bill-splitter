import type { Worker } from 'tesseract.js';
import { prepareImage } from './image';
import { addsUp, betterScan, parseReceiptLines, type OcrLine, type ScanResult } from './parse';

export { NotAnImageError } from './image';
export class NoTextError extends Error {}
export class ReaderUnavailableError extends Error {}

/** The one place that knows how receipts are read, so another reader can replace this one. */
export interface ReceiptReader {
  read(file: Blob, onProgress: (fraction: number) => void): Promise<ScanResult>;
  close(): Promise<void>;
}

async function recognize(worker: Worker, canvas: HTMLCanvasElement): Promise<ScanResult> {
  const { data } = await worker.recognize(canvas, {}, { blocks: true });
  canvas.width = canvas.height = 0; // frees the memory now, which matters on phones
  const lines: OcrLine[] = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.map((l) => ({ text: l.text, confidence: l.confidence }))));
  return parseReceiptLines(lines);
}

/** Reads receipts on this device with Tesseract. All its files come from our own site. */
export function createDeviceReader(): ReceiptReader {
  let starting: Promise<Worker> | null = null;
  let report: (fraction: number) => void = () => {};

  async function start(): Promise<Worker> {
    const { createWorker, OEM, PSM } = await import('tesseract.js');
    const files = new URL('ocr', document.baseURI).href;
    const worker = await createWorker('eng', OEM.LSTM_ONLY, {
      workerPath: `${files}/worker.min.js`,
      corePath: files,
      langPath: files,
      workerBlobURL: false,
      cacheMethod: 'none',
      logger: (m) => { if (m.status === 'recognizing text') report(m.progress); },
      errorHandler: () => {},
    });
    // Keeps a name and its price on one line even with a wide gap between them.
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
    return worker;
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
      report = (p) => onProgress(p / 2);
      let result = await recognize(worker, canvas);
      if (!addsUp(result)) {
        report = (p) => onProgress(0.5 + p / 2);
        result = betterScan(result, await recognize(worker, await prepareImage(file, true)));
      }
      if (result.items.length === 0 && result.printedTotalCents === null) throw new NoTextError();
      return result;
    },
    async close() {
      const worker = await starting?.catch(() => null);
      starting = null;
      await worker?.terminate();
    },
  };
}
