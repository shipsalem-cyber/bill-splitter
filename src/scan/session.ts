import { useSyncExternalStore } from 'react';
import { scanFiles, type Failure, type Progress } from './queue';
import { createDeviceReader } from './reader';

export interface ScanSession {
  tripId: string;
  running: boolean;
  progress: Progress | null;
  /** Set while waiting for the user to decide about an image that is already in the trip */
  duplicate: { name: string; answer(add: boolean): void } | null;
  addedIds: string[];
  failed: Failure[];
  error: string | null;
}

/** Lives outside the screens, so leaving the trip page does not lose a scan in progress. */
let session: ScanSession | null = null;
const listeners = new Set<() => void>();
const set = (patch: Partial<ScanSession> | null) => {
  session = patch && session ? { ...session, ...patch } : null;
  listeners.forEach((l) => l());
};

export function useScanSession(tripId: string): ScanSession | null {
  const current = useSyncExternalStore(
    (notify) => { listeners.add(notify); return () => listeners.delete(notify); },
    () => session,
  );
  return current?.tripId === tripId ? current : null;
}

/** True while any trip's images are being read; only one batch runs at a time. */
export const isScanning = () => session?.running ?? false;

export function dismissScan() {
  if (!isScanning()) set(null);
}

/** Returns the ids of the receipts that were added. */
export async function startScan(tripId: string, files: File[]): Promise<string[]> {
  if (isScanning() || files.length === 0) return [];
  session = { tripId, running: true, progress: null, duplicate: null, addedIds: [], failed: [], error: null };
  const reader = createDeviceReader();
  try {
    const { failed } = await scanFiles(tripId, files, {
      reader,
      onProgress: (progress) => set({ progress }),
      onAdded: (id) => set({ addedIds: [...session!.addedIds, id] }),
      confirmDuplicate: (name) => new Promise((resolve) => {
        set({ duplicate: { name, answer: (add) => { set({ duplicate: null }); resolve(add); } } });
      }),
    });
    set({ failed });
  } catch (e) {
    set({ error: e instanceof Error ? e.message : String(e) });
  } finally {
    set({ running: false, progress: null, duplicate: null });
    void reader.close();
  }
  return session!.addedIds;
}
