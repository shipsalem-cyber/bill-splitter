import { useState } from 'react';
import { makeBackup, readBackup, restoreBackup } from '../backup';
import { downloadFile } from '../share';
import { getTrip } from '../storage';
import type { Trip } from '../types';

export function SaveBackup({ trip }: { trip: Trip }) {
  return (
    <button type="button" onClick={() => { const b = makeBackup(trip); downloadFile(b.filename, b.text); }}>Save backup</button>
  );
}

export function RestoreBackup({ onRestored }: { onRestored(): void }) {
  const [error, setError] = useState<string | null>(null);
  const [existing, setExisting] = useState<Trip | null>(null);

  async function restore(trip: Trip, mode: 'replace' | 'copy') {
    try {
      await restoreBackup(trip, mode);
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
      const trip = readBackup(await file.text());
      if (await getTrip(trip.id)) setExisting(trip);
      else await restore(trip, 'replace');
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <>
      {error && <p className="error" role="alert">{error}</p>}
      {existing && (
        <div className="confirm" role="group" aria-label="This trip is already here">
          <p>{existing.name} is already on this device. Replacing it loses any changes made since the backup.</p>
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
