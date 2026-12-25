import { useRef, useState } from 'react';
import { formatMoney } from '../../money';
import { receiptProblems, receiptTotal, splitReceipt } from '../../receipt';
import { go, paths } from '../../route';
import type { Tip } from '../../types';
import { Chip, MoneyField, Notice, Page } from '../../ui';
import type { StepProps } from '../ReceiptPage';

const PERCENTS = [10, 15, 20];

export function TipAndPayer({ trip, receipt: r, update, error, onBack }: StepProps & { onBack(): void }) {
  const [problem, setProblem] = useState<string | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const setTip = (tip: Tip) => { setProblem(null); void update((x) => ({ ...x, tip })); };
  const shares = receiptProblems(r).length === 0 ? splitReceipt(r, trip.people) : null;

  async function done() {
    const unclear = page.current?.querySelector<HTMLInputElement>('[aria-invalid="true"]');
    if (unclear) {
      unclear.focus();
      return setProblem('Fix the highlighted price first');
    }
    const latest = await update((x) => x);
    if (!latest) return;
    const problems = receiptProblems(latest);
    if (problems.includes('no-payer')) return setProblem('Choose who paid');
    if (problems.length) return setProblem('Something is still missing. Go back and check the items.');
    go(paths.trip(trip.id));
  }

  return (
    <Page title="Tip and payer" back={{ href: paths.trip(trip.id), label: `Back to ${trip.name}` }}>
      {error && <Notice>{error}</Notice>}
      <h2 id="tip">Tip</h2>
      <div className="chips" role="group" aria-labelledby="tip" ref={page}>
        <Chip pressed={r.tip.kind === 'none'} onClick={() => setTip({ kind: 'none' })}>None</Chip>
        {PERCENTS.map((percent) => (
          <Chip key={percent} pressed={r.tip.kind === 'percent' && r.tip.percent === percent} onClick={() => setTip({ kind: 'percent', percent })}>{percent}%</Chip>
        ))}
        <Chip pressed={r.tip.kind === 'amount'} onClick={() => { if (r.tip.kind !== 'amount') setTip({ kind: 'amount', cents: 0 }); }}>Custom</Chip>
        {r.tip.kind === 'amount' && (
          <MoneyField label="Tip amount" placeholder="0.00" cents={r.tip.cents || null} onChange={(c, valid) => { if (valid) setTip({ kind: 'amount', cents: c ?? 0 }); }} />
        )}
      </div>
      {r.tip.kind === 'percent' && <p className="muted">Based on the items, before tax</p>}

      <h2 id="payer">Who paid?</h2>
      <div className="chips" role="group" aria-labelledby="payer">
        {trip.people.map((p) => (
          <Chip key={p.id} pressed={r.payerId === p.id} onClick={() => { setProblem(null); void update((x) => ({ ...x, payerId: p.id })); }}>{p.name}</Chip>
        ))}
      </div>

      <p className="total"><span>Total</span><strong>{formatMoney(receiptTotal(r), trip.currency)}</strong></p>
      {shares && (
        <ul className="rows" aria-label="Shares">
          {trip.people.map((p) => <li key={p.id} className="row"><span>{p.name}</span><span className="amount">{formatMoney(shares[p.id])}</span></li>)}
        </ul>
      )}
      <footer>
        {problem && <p className="error" role="alert">{problem}</p>}
        <div className="two">
          <button type="button" onClick={onBack}>Back</button>
          <button type="button" className="primary" onClick={() => void done()}>Done</button>
        </div>
      </footer>
    </Page>
  );
}
