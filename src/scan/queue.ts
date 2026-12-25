import { changeAmounts, newItem, newReceipt } from '../receipt';
import { getTrip, updateTrip } from '../storage';
import type { Receipt } from '../types';
import { today } from '../ui';
import type { ScanResult } from './parse';
import { keepPhoto } from './photos';
import { NotAnImageError, ReaderUnavailableError, type ReceiptReader } from './reader';

export type FailReason = 'not-image' | 'no-text' | 'unavailable';
export interface Failure { file: File; reason: FailReason }
export interface Progress { index: number; count: number; fraction: number }

/** SHA-256 of the file, or null where the browser does not offer it. */
export async function hashFile(file: Blob): Promise<string | null> {
  try {
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}

function toReceipt(scan: ScanResult, imageHash: string | null): Receipt {
  return changeAmounts({ ...newReceipt(today()), scanned: true, imageHash }, {
    items: scan.items.map((i) => newItem(i)),
    taxCents: scan.taxCents,
    serviceCents: scan.serviceCents,
    discountCents: scan.discountCents,
    printedTotalCents: scan.printedTotalCents,
  });
}

class Cancelled extends Error {}

/** Reads images one at a time and saves each receipt as soon as it is read. Stops if the trip is deleted. */
export async function scanFiles(tripId: string, files: File[], opts: {
  reader: ReceiptReader;
  onProgress(p: Progress): void;
  onAdded(receiptId: string): void;
  confirmDuplicate(name: string): Promise<boolean>;
  signal?: AbortSignal;
}): Promise<{ addedIds: string[]; failed: Failure[] }> {
  const addedIds: string[] = [];
  const failed: Failure[] = [];
  // Reading may hang for good, for example when a phone runs out of memory, so every wait can be cut short.
  const cancelled = new Promise<never>((_, reject) => {
    opts.signal?.addEventListener('abort', () => reject(new Cancelled()), { once: true });
  });
  cancelled.catch(() => {});
  const orCancel = <T>(work: Promise<T>) => Promise.race([work, cancelled]);

  for (const [index, file] of files.entries()) {
    if (opts.signal?.aborted) break;
    const progress = (fraction: number) => opts.onProgress({ index, count: files.length, fraction });
    progress(0);
    const trip = await getTrip(tripId);
    if (!trip) break;
    const hash = await hashFile(file);

    let scan: ScanResult;
    try {
      if (hash && trip.receipts.some((r) => r.imageHash === hash) && !(await orCancel(opts.confirmDuplicate(file.name)))) continue;
      scan = await orCancel(opts.reader.read(file, progress));
    } catch (e) {
      if (e instanceof Cancelled) break;
      if (e instanceof ReaderUnavailableError) {
        failed.push(...files.slice(index).map((f): Failure => ({ file: f, reason: 'unavailable' })));
        break;
      }
      failed.push({ file, reason: e instanceof NotAnImageError ? 'not-image' : 'no-text' });
      continue;
    }

    const receipt = toReceipt(scan, hash);
    if (!(await updateTrip(tripId, (t) => ({ ...t, receipts: [...t.receipts, receipt] })))) break;
    keepPhoto(receipt.id, file);
    addedIds.push(receipt.id);
    opts.onAdded(receipt.id);
  }
  return { addedIds, failed };
}
