import { useState } from 'react';
import { formatMoney } from '../money';
import { paths } from '../route';
import { settleTrip, settlementMessage, type Settlement } from '../settle';
import { copyText, shareText, type ShareResult } from '../share';
import type { Trip } from '../types';
import { Icon, Notice, Page } from '../ui';
import { useTrip } from '../useTrip';
import { NotFound } from './TripPage';

export function SettlePage({ tripId }: { tripId: string }) {
  const { trip, error } = useTrip(tripId);
  if (trip === undefined) return null;
  if (trip === null) return <NotFound error={error} />;
  let settlement: Settlement;
  try {
    settlement = settleTrip(trip);
  } catch (e) {
    return (
      <Page title="Settle up" back={{ href: paths.trip(trip.id), label: `Back to ${trip.name}` }}>
        <Notice>The amounts don't add up, so no result is shown. ({(e as Error).message})</Notice>
      </Page>
    );
  }
  return <Result trip={trip} settlement={settlement} />;
}

function Result({ trip, settlement: s }: { trip: Trip; settlement: Settlement }) {
  const [outcome, setOutcome] = useState<ShareResult | null>(null);
  const message = settlementMessage(trip, s);
  const person = (id: string) => trip.people.find((p) => p.id === id)?.name ?? '?';
  const receipt = (id: string) => trip.receipts.find((r) => r.id === id)?.name.trim() || 'Receipt';

  return (
    <Page title="Settle up" subtitle={`${trip.name}, ${formatMoney(s.total, trip.currency)} in total`} back={{ href: paths.trip(trip.id), label: `Back to ${trip.name}` }}>
      <div className="columns">
        <div className="column">
          {s.payments.length === 0 && <p>{s.unfinishedIds.length === trip.receipts.length ? 'Nothing to settle yet' : 'Everyone is settled up'}</p>}
          {s.payments.length > 0 && (
            <ul className="rows" aria-label="Payments">
              {s.payments.map((p) => (
                <li key={`${p.from}-${p.to}`} className="row total">
                  <span>{person(p.from)} pays {person(p.to)}</span><strong>{formatMoney(p.cents)}</strong>
                </li>
              ))}
            </ul>
          )}
          {s.unfinishedIds.map((id) => <Notice key={id}>{receipt(id)} is unfinished and not included</Notice>)}
        </div>

        <div className="column">
          <h2>Each person</h2>
          <div>
            {s.balances.map((b) => (
              <details key={b.personId}>
                <summary className="person"><span>{person(b.personId)}<small>Paid {formatMoney(b.paid)}, share {formatMoney(b.share)}</small></span></summary>
                <ul className="rows">
                  {b.byReceipt.map((x) => (
                    <li key={x.receiptId}><a className="row" href={paths.receipt(trip.id, x.receiptId)}><span>{receipt(x.receiptId)}</span><span className="amount">{formatMoney(x.share)}</span></a></li>
                  ))}
                  {b.byReceipt.length === 0 && <li className="muted">Not on any finished receipt</li>}
                </ul>
              </details>
            ))}
          </div>
        </div>
      </div>

      <footer>
        <p className="muted" aria-live="polite">{outcome === 'copied' ? 'Copied. Paste it into your group chat.' : ''}</p>
        {outcome === 'failed' && (
          <div className="field">
            <label htmlFor="message">Message</label>
            <textarea id="message" readOnly rows={5} value={message} onFocus={(e) => e.target.select()} />
          </div>
        )}
        <div className="two">
          <button type="button" onClick={async () => setOutcome(await copyText(message))}>Copy</button>
          <button type="button" className="primary" onClick={async () => setOutcome(await shareText(message))}><Icon name="share" />Share</button>
        </div>
      </footer>
    </Page>
  );
}
