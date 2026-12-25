import { useRef, useState } from 'react';
import { formatMoney } from '../../money';
import { changeAmounts, newItem, receiptDifference, receiptProblems, separateItem } from '../../receipt';
import { go, paths } from '../../route';
import type { Cents, Item, Receipt } from '../../types';
import { ConfirmButton, Icon, MoneyField, Notice, Page, TextField } from '../../ui';
import type { StepProps } from '../ReceiptPage';

const isBlank = (i: Item) => !i.name.trim() && i.cents === null;

function differenceText(cents: Cents): string {
  return `Items are ${formatMoney(Math.abs(cents))} ${cents > 0 ? 'short of' : 'over'} the total`;
}

function Photo({ url }: { url: string }) {
  const [zoomed, setZoomed] = useState(false);
  return (
    <button type="button" className={zoomed ? 'photo zoomed' : 'photo'} aria-label={zoomed ? 'Shrink photo' : 'Zoom photo'} onClick={() => setZoomed(!zoomed)}>
      <img src={url} alt="" />
    </button>
  );
}

export function CheckItems({ trip, receipt: r, update, error, photoUrl, onDelete, onConfirmed }: StepProps & {
  photoUrl?: string;
  onDelete(): Promise<boolean>;
  onConfirmed(): void;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const difference = receiptDifference(r);
  const noTotal = r.scanned && r.printedTotalCents === null;

  const amounts = (patch: Partial<Receipt>) => { setProblem(null); setAsking(false); void update((x) => changeAmounts(x, patch)); };
  const changeItem = (id: string, patch: Partial<Item>) => {
    setProblem(null);
    setAsking(false);
    void update((x) => {
      const items = x.items.map((i) => (i.id === id ? { ...i, ...patch, doubtful: false } : i));
      return 'cents' in patch ? changeAmounts(x, { items }) : { ...x, items };
    });
  };
  /** Tax and similar amounts keep their last clear value while the text is unclear; Next stays blocked. */
  const extra = (key: 'taxCents' | 'serviceCents' | 'discountCents') => (c: Cents | null, valid: boolean) => { if (valid) amounts({ [key]: c ?? 0 }); };

  async function next() {
    setAsking(false);
    const unclear = form.current?.querySelector<HTMLInputElement>('[aria-invalid="true"]');
    if (unclear) {
      unclear.focus();
      return setProblem('Fix the highlighted price first');
    }
    const latest = await update((x) => ({ ...x, items: x.items.filter((i) => !isBlank(i)) }));
    if (!latest) return;
    const problems = receiptProblems(latest);
    if (problems.includes('missing-price')) return setProblem('Every item needs a price');
    if (problems.includes('no-items')) return setProblem('Add at least one item with a price');
    if (problems.includes('discount-too-large')) return setProblem('The discount is more than the items');
    if (problems.includes('mismatch') || problems.includes('no-total')) return setAsking(true);
    onConfirmed();
  }

  return (
    <Page title="Check the items" subtitle={photoUrl ? 'Compare with the photo and fix any mistakes' : undefined} back={{ href: paths.trip(trip.id), label: `Back to ${trip.name}` }}>
      {error && <Notice>{error}</Notice>}
      <form ref={form} onSubmit={(e) => { e.preventDefault(); void next(); }}>
        {photoUrl && <Photo url={photoUrl} />}
        <div className="name-date">
          <TextField label="Receipt name" placeholder="Dinner" value={r.name} onChange={(name) => void update((x) => ({ ...x, name }))} />
          <div className="field">
            <label htmlFor="date">Date</label>
            <input id="date" type="date" value={r.date} onChange={(e) => { const date = e.target.value; if (date) void update((x) => ({ ...x, date })); }} />
          </div>
        </div>

        <ul className="rows items">
          {r.items.map((i, n) => (
            <li key={i.id} className={i.doubtful ? 'doubtful' : undefined}>
              <div className="item">
                <TextField label={`Item ${n + 1} name`} hideLabel placeholder="Item" value={i.name} onChange={(name) => changeItem(i.id, { name })} />
                <MoneyField label={`Item ${n + 1} price`} hideLabel placeholder={i.doubtful ? '?' : '0.00'} cents={i.cents} onChange={(cents) => changeItem(i.id, { cents })} />
                <button type="button" className="icon-button" aria-label={`Delete item ${n + 1}`} onClick={() => { setProblem(null); setAsking(false); void update((x) => changeAmounts(x, { items: x.items.filter((y) => y.id !== i.id) })); }}><Icon name="close" /></button>
              </div>
              {i.doubtful && <small>Check this line</small>}
              {i.quantity > 1 && i.quantity <= 20 && (
                <button type="button" className="link" aria-label={`Separate into ${i.quantity}, ${i.name}`} onClick={() => void update((x) => ({ ...x, items: x.items.flatMap((y) => (y.id === i.id ? separateItem(y) : [y])) }))}>
                  Separate into {i.quantity}
                </button>
              )}
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => void update((x) => ({ ...x, items: [...x.items, newItem()] }))}><Icon name="plus" />Add item</button>

        <div className="amounts">
          <MoneyField label="Tax" placeholder="0.00" cents={r.taxCents || null} onChange={extra('taxCents')} />
          <MoneyField label="Service charge" placeholder="0.00" cents={r.serviceCents || null} onChange={extra('serviceCents')} />
          <MoneyField label="Discount" placeholder="0.00" cents={r.discountCents || null} onChange={extra('discountCents')} />
          <MoneyField label="Receipt total" placeholder="Optional" cents={r.printedTotalCents} onChange={(c, valid) => { if (valid) amounts({ printedTotalCents: c }); }} />
        </div>
        {r.taxCents > 0 && (
          <label className="check">
            <input type="checkbox" checked={r.taxIncluded} onChange={(e) => amounts({ taxIncluded: e.target.checked, taxIncludedByHand: true })} />
            Tax is already included in the prices
          </label>
        )}

        {noTotal && !asking && <Notice>The total couldn't be read. Enter it to check the items.</Notice>}
        {difference !== null && difference !== 0 && !asking && <Notice>{differenceText(difference)}</Notice>}
        <footer>
          {problem && <p className="error" role="alert">{problem}</p>}
          {asking && (noTotal || difference !== null) && (
            <div role="group" aria-label={noTotal ? 'No total to check against' : 'The total does not match'} className="confirm">
              <p>{noTotal ? "There is no total to check against" : differenceText(difference!)}. Some lines may be missing or misread.</p>
              <button
                type="button"
                onClick={async () => { if (await update((x) => ({ ...x, mismatchAccepted: true }))) onConfirmed(); }}
              >Continue anyway</button>
            </div>
          )}
          <button className="primary">Next</button>
          <ConfirmButton label="Delete receipt" question="Delete this receipt?" onConfirm={async () => { if (await onDelete()) go(paths.trip(trip.id)); }} />
        </footer>
      </form>
    </Page>
  );
}
