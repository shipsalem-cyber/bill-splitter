import { useState } from 'react';
import { formatMoney } from '../../money';
import { paths } from '../../route';
import type { Item } from '../../types';
import { Chip, Notice, Page } from '../../ui';
import type { StepProps } from '../ReceiptPage';

export function WhoHadWhat({ trip, receipt: r, update, error, onBack, onNext }: StepProps & { onBack(): void; onNext(): void }) {
  const [problem, setProblem] = useState<string | null>(null);
  const everyone = trip.people.map((p) => p.id);
  const nameOf = (i: Item) => i.name.trim() || `Item ${r.items.indexOf(i) + 1}`;

  const setPeople = (itemId: string, fn: (ids: string[]) => string[]) => {
    setProblem(null);
    void update((x) => ({ ...x, items: x.items.map((i) => (i.id === itemId ? { ...i, personIds: fn(i.personIds) } : i)) }));
  };

  async function next() {
    const latest = await update((x) => x);
    if (!latest) return;
    const open = latest.items.filter((i) => i.personIds.length === 0);
    if (open.length) return setProblem(`Choose who had: ${open.map((i) => i.name.trim() || `Item ${latest.items.indexOf(i) + 1}`).join(', ')}`);
    onNext();
  }

  return (
    <Page title="Who had what" subtitle="Tap everyone who shared each item" back={{ href: paths.trip(trip.id), label: `Back to ${trip.name}` }}>
      {error && <Notice>{error}</Notice>}
      <ul className="rows people">
        {r.items.map((i) => {
          const all = everyone.every((id) => i.personIds.includes(id));
          return (
            <li key={i.id}>
              <p className="total"><span>{nameOf(i)}</span><span className="amount">{formatMoney(i.cents ?? 0)}</span></p>
              <div className="chips">
                {trip.people.map((p) => (
                  <Chip
                    key={p.id} aria-label={`${p.name}, ${nameOf(i)}`} pressed={i.personIds.includes(p.id)}
                    onClick={() => setPeople(i.id, (ids) => (ids.includes(p.id) ? ids.filter((x) => x !== p.id) : [...ids, p.id]))}
                  >{p.name}</Chip>
                ))}
                {everyone.length > 1 && <Chip aria-label={`Everyone, ${nameOf(i)}`} pressed={all} onClick={() => setPeople(i.id, () => (all ? [] : everyone))}>Everyone</Chip>}
              </div>
            </li>
          );
        })}
      </ul>
      <footer>
        {problem && <p className="error" role="alert">{problem}</p>}
        <div className="two">
          <button type="button" onClick={onBack}>Back</button>
          <button type="button" className="primary" onClick={() => void next()}>Next</button>
        </div>
      </footer>
    </Page>
  );
}
