import { useState } from 'react';
import { cancelScan } from '../scan/session';
import { deleteTrip } from '../storage';
import type { Trip } from '../types';
import { ConfirmDelete } from '../ui';

/** Asks first, then removes the trip with everything stored for it. */
export function DeleteTrip({ trip, onCancel, onDeleted }: { trip: Trip; onCancel(): void; onDeleted(): void }) {
  const [failed, setFailed] = useState(false);
  const count = trip.receipts.length;
  const contents = count === 0 ? '' : ` with its ${count} ${count === 1 ? 'receipt' : 'receipts'} and any photos`;

  async function remove() {
    try {
      await deleteTrip(trip.id);
    } catch {
      return setFailed(true);
    }
    cancelScan(trip.id);
    onDeleted();
  }

  return (
    <>
      <ConfirmDelete question={`Delete “${trip.name}”${contents}? This can't be undone.`} onCancel={onCancel} onConfirm={() => void remove()} />
      {failed && <p className="error" role="alert">The trip couldn't be deleted. Try again.</p>}
    </>
  );
}
