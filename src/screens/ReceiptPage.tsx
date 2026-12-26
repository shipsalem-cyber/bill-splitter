import { useEffect, useRef, useState } from 'react';
import { formatMoney } from '../money';
import { leftToShare, receiptProblems, sharesOf, type Problem } from '../receipt';
import { go, paths } from '../route';
import { deleteReceipt, getPhoto } from '../storage';
import type { Cents, Person, Receipt, Trip } from '../types';
import { Chip, ConfirmButton, MoneyField, Notice, Page, TextField } from '../ui';
import { useTrip } from '../useTrip';
import { NotFound } from './TripPage';

/** Another tab may have removed someone since this screen was drawn. */
function onTrip(r: Receipt, people: Person[]): Receipt {
  const here = (id: string) => people.some((p) => p.id === id);
  const personIds = r.personIds.filter(here);
  return {
    ...r, personIds, payerId: r.payerId && here(r.payerId) ? r.payerId : null,
    fixed: Object.fromEntries(Object.entries(r.fixed).filter(([id]) => personIds.includes(id))),
  };
}

function amountsText(r: Receipt): string {
  const left = leftToShare(r);
  return left < 0 ? `The typed amounts are ${formatMoney(-left)} over the total` : `The typed amounts are ${formatMoney(left)} short of the total`;
}

export function ReceiptPage({ tripId, receiptId }: { tripId: string; receiptId: string }) {
  const { trip, change, error } = useTrip(tripId);
  if (trip === undefined) return null;
  if (trip === null) return <NotFound error={error} />;
  const receipt = trip.receipts.find((r) => r.id === receiptId);
  if (!receipt) {
    return (
      <main className="page narrow">
        <h1>Receipt not found</h1>
        <a className="button" href={paths.trip(trip.id)}>Back to {trip.name}</a>
      </main>
    );
  }
  const update = async (fn: (r: Receipt) => Receipt) => {
    let result: Receipt | null = null;
    const ok = await change((t) => ({ ...t, receipts: t.receipts.map((r) => (r.id === receiptId ? (result = onTrip(fn(r), t.people)) : r)) }));
    return ok ? result : null;
  };
  return <Editor trip={trip} receipt={receipt} error={error} update={update} />;
}

function Editor({ trip, receipt: r, error, update }: {
  trip: Trip;
  receipt: Receipt;
  error: string | null;
  /** Saves a change and returns the receipt as saved, or null if it could not be saved. */
  update(fn: (r: Receipt) => Receipt): Promise<Receipt | null>;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const photo = usePhoto(r.id);
  const shares = sharesOf(r, trip.people);
  const everyone = trip.people.every((p) => r.personIds.includes(p.id));
  const edit = (fn: (r: Receipt) => Receipt) => { setProblem(null); void update(fn); };

  const setSharers = (choose: (ids: string[]) => string[]) => edit((x) => {
    const personIds = choose(x.personIds);
    return { ...x, personIds, fixed: Object.fromEntries(Object.entries(x.fixed).filter(([id]) => personIds.includes(id))) };
  });
  const setAmount = (id: string, cents: Cents | null, valid: boolean) => {
    if (!valid) return setProblem(null);
    edit((x) => {
      const { [id]: _, ...others } = x.fixed;
      return { ...x, fixed: cents === null ? others : { ...others, [id]: cents } };
    });
  };

  async function done() {
    const unclear = form.current?.querySelector<HTMLInputElement>('[aria-invalid="true"]');
    if (unclear) {
      unclear.focus();
      return setProblem('Fix the highlighted amount first');
    }
    // Pressing Done with the total in view is what confirms it.
    const latest = await update((x) => ({ ...x, unsure: false }));
    if (!latest) return;
    const texts: Record<Problem, string> = {
      'no-total': 'Enter the total', unsure: '', 'no-sharers': 'Choose who shared it', amounts: amountsText(latest), 'no-payer': 'Choose who paid',
    };
    const [first] = receiptProblems(latest);
    if (first) return setProblem(texts[first]);
    go(paths.trip(trip.id));
  }

  return (
    <Page narrow={!photo} title={r.name.trim() || 'Receipt'} back={{ href: paths.trip(trip.id), label: `Back to ${trip.name}` }}>
      {error && <Notice>{error}</Notice>}
      <form ref={form} className={photo ? 'columns' : undefined} onSubmit={(e) => { e.preventDefault(); void done(); }}>
        {photo && <Photo url={photo} />}
        <div className="column">
          <div className={r.unsure ? 'total-field unsure' : 'total-field'}>
            <MoneyField label={`Total (${trip.currency})`} placeholder="0.00" cents={r.totalCents} onChange={(totalCents) => edit((x) => ({ ...x, totalCents, unsure: false }))} />
          </div>
          {r.unsure && <Notice>Check the total against the photo</Notice>}
          {photo && r.totalCents === null && <Notice>Type the total from the photo</Notice>}
          <div className="name-date">
            <TextField label="Receipt name" placeholder="Dinner" value={r.name} onChange={(name) => edit((x) => ({ ...x, name }))} />
            <div className="field">
              <label htmlFor="date">Date</label>
              <input id="date" type="date" value={r.date} onChange={(e) => { const date = e.target.value; if (date) edit((x) => ({ ...x, date })); }} />
            </div>
          </div>

          <h2 id="sharers">Who shared it?</h2>
          <div className="chips" role="group" aria-labelledby="sharers">
            {trip.people.map((p) => (
              <Chip key={p.id} pressed={r.personIds.includes(p.id)} onClick={() => setSharers((ids) => (ids.includes(p.id) ? ids.filter((x) => x !== p.id) : [...ids, p.id]))}>{p.name}</Chip>
            ))}
            {trip.people.length > 1 && <Chip pressed={everyone} onClick={() => setSharers(() => (everyone ? [] : trip.people.map((p) => p.id)))}>Everyone</Chip>}
          </div>
          {r.personIds.length > 0 && (
            <div>
              <p className="muted">Shared equally. Type an amount for anyone who had more or less.</p>
              {trip.people.filter((p) => r.personIds.includes(p.id)).map((p) => (
                <div key={p.id} className="share">
                  <span aria-hidden="true">{p.name}</span>
                  <MoneyField
                    label={`${p.name}'s amount`} hideLabel placeholder={shares ? formatMoney(shares[p.id]) : ''}
                    cents={r.fixed[p.id] ?? null} onChange={(c, valid) => setAmount(p.id, c, valid)}
                  />
                </div>
              ))}
            </div>
          )}
          {receiptProblems(r).includes('amounts') && <Notice>{amountsText(r)}</Notice>}

          <h2 id="payer">Who paid?</h2>
          <div className="chips" role="group" aria-labelledby="payer">
            {trip.people.map((p) => <Chip key={p.id} pressed={r.payerId === p.id} onClick={() => edit((x) => ({ ...x, payerId: p.id }))}>{p.name}</Chip>)}
          </div>

          <footer>
            {problem && <p className="error" role="alert">{problem}</p>}
            <button className="primary">Done</button>
            {failed && <p className="error" role="alert">The receipt couldn't be deleted. Try again.</p>}
            <ConfirmButton
              label="Delete receipt" question="Delete this receipt and its photo?"
              onConfirm={() => { deleteReceipt(trip.id, r.id).then(() => go(paths.trip(trip.id)), () => setFailed(true)); }}
            />
          </footer>
        </div>
      </form>
    </Page>
  );
}

/** A link to the saved photo, or null when there is none. */
function usePhoto(receiptId: string): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let current: string | null = null;
    let gone = false;
    getPhoto(receiptId).then((photo) => {
      if (gone || !photo) return;
      current = URL.createObjectURL(photo);
      setUrl(current);
    }, () => {});
    return () => { gone = true; if (current) URL.revokeObjectURL(current); };
  }, [receiptId]);
  return url;
}

function Photo({ url }: { url: string }) {
  const [zoomed, setZoomed] = useState(false);
  return (
    <button type="button" className={zoomed ? 'photo zoomed' : 'photo'} aria-label={zoomed ? 'Shrink photo' : 'Zoom photo'} onClick={() => setZoomed(!zoomed)}>
      <img src={url} alt="" />
    </button>
  );
}
