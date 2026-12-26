import { newReceipt } from '../receipt';
import { addReceipt, getTrip } from '../storage';
import { today } from '../ui';
import { NotAnImageError, ReaderUnavailableError, type ReceiptReader, type TotalScan } from './reader';

export type FailReason = 'not-image' | 'photo-lost' | 'unavailable';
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

class Cancelled extends Error {}

/** Reads images one at a time and saves each receipt as soon as it is read. Stops if the trip is deleted. */
export async function scanFiles(tripId: string, files: File[], opts: {
  reader: ReceiptReader;
  /** Makes the smaller copy that is kept with the receipt */
  shrink(file: Blob): Promise<Blob | null>;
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

    let scan: TotalScan;
    try {
      if (hash && trip.receipts.some((r) => r.imageHash === hash) && !(await orCancel(opts.confirmDuplicate(file.name)))) continue;
      scan = await orCancel(opts.reader.read(file, progress));
    } catch (e) {
      if (e instanceof Cancelled) break;
      if (e instanceof ReaderUnavailableError) {
        failed.push(...files.slice(index).map((f): Failure => ({ file: f, reason: 'unavailable' })));
        break;
      }
      if (e instanceof NotAnImageError) {
        failed.push({ file, reason: 'not-image' });
        continue;
      }
      // The photo is still worth keeping: the total can be typed from it.
      scan = { totalCents: null, sure: false };
    }

    const photo = await opts.shrink(file).catch(() => null);
    if (opts.signal?.aborted) break;
    const receipt = { ...newReceipt(today()), imageHash: hash, totalCents: scan.totalCents, unsure: scan.totalCents !== null && !scan.sure };
    const { added, photoSaved } = await addReceipt(tripId, receipt, photo);
    if (!added) break;
    if (!photoSaved) failed.push({ file, reason: 'photo-lost' });
    addedIds.push(receipt.id);
    opts.onAdded(receipt.id);
  }
  return { addedIds, failed };
}
