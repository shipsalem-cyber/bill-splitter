import { useState } from 'react';
import { makeBackup, readBackup, restoreBackup, type Backup } from '../backup';
import { downloadFile } from '../share';
import { getPhoto, getTrip } from '../storage';
import type { Trip } from '../types';

export function SaveBackup({ trip }: { trip: Trip }) {
  async function save() {
    const photos: Record<string, Blob> = {};
    for (const r of trip.receipts) {
      const photo = await getPhoto(r.id);
      if (photo) photos[r.id] = photo;
    }
    const b = await makeBackup(trip, photos);
    downloadFile(b.filename, b.text);
  }
  return <button type="button" onClick={() => void save()}>Save backup</button>;
}

export function RestoreBackup({ onRestored }: { onRestored(): void }) {
  const [error, setError] = useState<string | null>(null);
  const [existing, setExisting] = useState<Backup | null>(null);

  async function restore(backup: Backup, mode: 'replace' | 'copy') {
    try {
      await restoreBackup(backup, mode);
      setExisting(null);
      onRestored();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function read(file: File) {
    setError(null);
    setExisting(null);
    try {
      const backup = readBackup(await file.text());
      if (await getTrip(backup.trip.id)) setExisting(backup);
      else await restore(backup, 'replace');
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <>
      {error && <p className="error" role="alert">{error}</p>}
      {existing && (
        <div className="confirm" role="group" aria-label="This trip is already here">
          <p>{existing.trip.name} is already on this device. Replacing it loses any changes made since the backup.</p>
          <div className="two">
            <button type="button" className="danger" onClick={() => void restore(existing, 'replace')}>Replace</button>
            <button type="button" onClick={() => void restore(existing, 'copy')}>Keep both</button>
          </div>
        </div>
      )}
      <label className="file-button">
        Restore a backup
        <input
          type="file" accept=".json,application/json" className="sr-only"
          onChange={(e) => { const file = e.target.files?.[0]; if (file) void read(file); e.target.value = ''; }}
        />
      </label>
    </>
  );
}
