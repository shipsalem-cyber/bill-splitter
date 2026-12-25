import { useState } from 'react';
import { formatMoney } from '../money';
import { newItem, newReceipt, receiptProblems, receiptTotal } from '../receipt';
import { go, paths } from '../route';
import { dropPhoto } from '../scan/photos';
import { cancelScan } from '../scan/session';
import { addPerson, canRemovePerson, deleteTrip } from '../storage';
import type { Receipt, Trip } from '../types';
import { ConfirmButton, Icon, Notice, Page, TextField, formatDate, today } from '../ui';
import { AddReceipt } from './AddReceipt';
import { SaveBackup } from './BackupControls';
import { useTrip, type TripState } from '../useTrip';

const toTrips = { href: paths.trips, label: 'Back to trips' };

export function NotFound({ error }: { error: string | null }) {
  return (
    <main className="page">
      <h1>{error ? 'Something went wrong' : 'Trip not found'}</h1>
      <p className="muted">{error ?? 'It may have been deleted, or saved in a different browser.'}</p>
      <a className="button" href={paths.trips}>Back to trips</a>
    </main>
  );
}

export function TripPage({ tripId }: { tripId: string }) {
  const state = useTrip(tripId);
  const { trip, error } = state;
  if (trip === undefined) return null;
  if (trip === null) return <NotFound error={error} />;

  const finished = trip.receipts.filter((r) => receiptProblems(r).length === 0);
  const total = finished.reduce((sum, r) => sum + receiptTotal(r), 0);
  const receipts = [...trip.receipts].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <Page title={trip.name} subtitle={trip.people.map((p) => p.name).join(', ')} back={toTrips}>
      {error && <Notice>{error}</Notice>}
      {receipts.length === 0 && <p className="muted">No receipts yet.</p>}
      <ul className="rows">
        {receipts.map((r) => <li key={r.id}><ReceiptRow trip={trip} receipt={r} /></li>)}
      </ul>
      <p className="total"><span>Trip total</span><strong>{formatMoney(total, trip.currency)}</strong></p>
      <Settings trip={trip} change={state.change} />
      <footer>
        <AddReceipt tripId={trip.id} onAdded={state.reload}><button
          type="button"
          onClick={async () => {
            const r = { ...newReceipt(today()), items: [newItem()] };
            if (await state.change((t) => ({ ...t, receipts: [...t.receipts, r] }))) go(paths.receipt(trip.id, r.id));
          }}
        ><Icon name="edit" />Type it in</button></AddReceipt>
        <a className="button primary" href={paths.settle(trip.id)}>Settle up</a>
      </footer>
    </Page>
  );
}

function ReceiptRow({ trip, receipt: r }: { trip: Trip; receipt: Receipt }) {
  const finished = receiptProblems(r).length === 0;
  const payer = trip.people.find((p) => p.id === r.payerId);
  return (
    <a className="row" href={paths.receipt(trip.id, r.id)}>
      <span>
        {r.name.trim() || 'Receipt'}
        <small>{formatDate(r.date)}{finished && payer ? `, ${payer.name} paid` : ''}</small>
      </span>
      {finished ? <span className="amount">{formatMoney(receiptTotal(r))}</span> : <span className="tag">Unfinished</span>}
    </a>
  );
}

function Settings({ trip, change }: { trip: Trip; change: TripState['change'] }) {
  const [message, setMessage] = useState<string | null>(null);
  const [name, setName] = useState('');

  const onReceipt = (person: string) => `${person} is on a receipt. Take them off it first.`;

  return (
    <details>
      <summary>People and settings</summary>
      <TextField label="Trip name" value={trip.name} onChange={(v) => { if (v.trim()) void change((t) => ({ ...t, name: v.trim() })); }} />
      <ul className="rows">
        {trip.people.map((p) => (
          <li key={p.id} className="row">
            <span>{p.name}</span>
            {trip.people.length > 1 && (
              <button
                type="button" className="icon-button" aria-label={`Remove ${p.name}`}
                onClick={() => {
                  if (!canRemovePerson(trip, p.id)) return setMessage(onReceipt(p.name));
                  setMessage(null);
                  void change((t) => (canRemovePerson(t, p.id) ? { ...t, people: t.people.filter((x) => x.id !== p.id) } : t));
                }}
              ><Icon name="close" /></button>
            )}
          </li>
        ))}
      </ul>
      {message && <p className="error" role="alert">{message}</p>}
      <form
        className="inline"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            addPerson(trip, name);
          } catch (err) {
            return setMessage((err as Error).message);
          }
          setMessage(null);
          if (await change((t) => addPerson(t, name))) setName('');
        }}
      >
        <TextField key={trip.people.length} label="New person" value={name} onChange={setName} />
        <button>Add person</button>
      </form>
      <SaveBackup trip={trip} />
      <ConfirmButton label="Delete trip" question="Delete this trip and its receipts?" onConfirm={async () => {
        await deleteTrip(trip.id);
        cancelScan(trip.id);
        trip.receipts.forEach((r) => dropPhoto(r.id));
        go(paths.trips);
      }} />
    </details>
  );
}
