import { useCallback, useEffect, useState } from 'react';
import { paths } from '../route';
import { listTrips } from '../storage';
import type { Trip } from '../types';
import { Icon, Notice, Page } from '../ui';
import { RestoreBackup } from './BackupControls';
import { DeleteTrip } from './DeleteTrip';

export function TripList() {
  const [trips, setTrips] = useState<Trip[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const load = useCallback(() => { listTrips().then(setTrips, () => setFailed(true)); }, []);
  useEffect(load, [load]);

  return (
    <Page title="Trips">
      {failed && <Notice>This browser can't open saved trips. Private browsing may be blocking it.</Notice>}
      {trips?.length === 0 && <p className="muted">Keep a trip's receipts together, then settle up once. Everything stays on this device.</p>}
      <ul className="rows trips">
        {trips?.map((t) => (
          <li key={t.id}>
            <div className="row-with-action">
              <a className="row" href={paths.trip(t.id)}>
                <span>{t.name}<small>{t.people.map((p) => p.name).join(', ')}</small></span>
                <small>{t.receipts.length} {t.receipts.length === 1 ? 'receipt' : 'receipts'}</small>
              </a>
              <button type="button" className="icon-button" aria-label={`Delete ${t.name}`} onClick={() => setDeleting(t.id)}><Icon name="trash" /></button>
            </div>
            {deleting === t.id && <DeleteTrip trip={t} onCancel={() => setDeleting(null)} onDeleted={() => { setDeleting(null); load(); }} />}
          </li>
        ))}
      </ul>
      <footer>
        <RestoreBackup onRestored={load} />
        <a className="button primary" href={paths.newTrip}>New trip</a>
      </footer>
    </Page>
  );
}
