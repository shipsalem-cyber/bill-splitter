import { allocate } from './money';
import type { Cents, Item, Person, Receipt } from './types';

export function newReceipt(date: string): Receipt {
  return {
    id: crypto.randomUUID(), scanned: false, name: '', date, items: [], taxCents: 0, taxIncluded: false, taxIncludedByHand: false, serviceCents: 0,
    discountCents: 0, printedTotalCents: null, mismatchAccepted: false, tip: { kind: 'none' }, payerId: null, imageHash: null,
  };
}

const added = (r: Receipt): Cents => (r.taxIncluded ? 0 : r.taxCents) + r.serviceCents - r.discountCents;

/** Items with no price yet count as zero. */
export function itemsTotal(r: Receipt): Cents {
  return r.items.reduce((sum, i) => sum + (i.cents ?? 0), 0);
}

export function tipCents(r: Receipt): Cents {
  if (r.tip.kind === 'amount') return r.tip.cents;
  if (r.tip.kind === 'percent') return Math.round((itemsTotal(r) * r.tip.percent) / 100);
  return 0;
}

export function receiptTotal(r: Receipt): Cents {
  return itemsTotal(r) + added(r) + tipCents(r);
}

/** Printed total minus what the lines add up to, before any tip. Null when no total was printed. */
export function receiptDifference(r: Receipt): Cents | null {
  return r.printedTotalCents === null ? null : r.printedTotalCents - itemsTotal(r) - added(r);
}

export function inferTaxIncluded(r: Receipt): boolean {
  return r.taxCents > 0 && itemsTotal(r) + r.serviceCents - r.discountCents === r.printedTotalCents;
}

/** Applies a change to any amount, then checks again whether tax is included and the total matches. */
export function changeAmounts(r: Receipt, patch: Partial<Receipt>): Receipt {
  const next = { ...r, ...patch, mismatchAccepted: false };
  return next.taxIncludedByHand ? next : { ...next, taxIncluded: inferTaxIncluded(next) };
}

/** Turns "2 Burger 28.00" into two burgers at 14.00. */
export function separateItem(item: Item): Item[] {
  const count = Math.max(1, item.quantity);
  const prices = item.cents === null ? null : allocate(item.cents, Array(count).fill(1));
  const name = item.name.replace(/^\d{1,2}\s*[xX×]?\s+/, '');
  return Array.from({ length: count }, (_, i) => ({
    ...item, id: crypto.randomUUID(), name, quantity: 1, cents: prices && prices[i],
  }));
}

export function newItem(over: Partial<Item> = {}): Item {
  return { id: crypto.randomUUID(), name: '', cents: null, quantity: 1, personIds: [], doubtful: false, ...over };
}

export type Problem = 'no-items' | 'missing-price' | 'unassigned' | 'discount-too-large' | 'mismatch' | 'no-total' | 'no-payer';

/** What still has to be done. An empty list means the receipt is finished. */
export function receiptProblems(r: Receipt): Problem[] {
  const problems: Problem[] = [];
  const missing = r.items.some((i) => i.cents === null);
  if (missing) problems.push('missing-price');
  else if (itemsTotal(r) <= 0) problems.push('no-items');
  if (r.items.some((i) => i.personIds.length === 0)) problems.push('unassigned');
  if (!missing && itemsTotal(r) > 0 && r.discountCents > itemsTotal(r)) problems.push('discount-too-large');
  if (receiptDifference(r) && !r.mismatchAccepted) problems.push('mismatch');
  if (r.scanned && r.printedTotalCents === null && !r.mismatchAccepted) problems.push('no-total');
  if (!r.payerId) problems.push('no-payer');
  return problems;
}

/** Each person's share in cents. The shares always equal the receipt total. */
export function splitReceipt(r: Receipt, people: Person[]): Record<string, Cents> {
  const problems = receiptProblems(r);
  if (problems.length) throw new Error(`Receipt is unfinished: ${problems.join(', ')}`);

  const subtotals = people.map(() => 0);
  r.items.forEach((item, index) => {
    const sharers = people.flatMap((p, i) => (item.personIds.includes(p.id) ? [i] : []));
    if (sharers.length !== item.personIds.length) throw new Error('An item names someone who is not on the trip');
    const start = index % sharers.length;
    const order = [...sharers.slice(start), ...sharers.slice(0, start)];
    allocate(item.cents!, order.map(() => 1)).forEach((c, k) => { subtotals[order[k]] += c; });
  });

  const extras = allocate(added(r) + tipCents(r), subtotals);
  const shares = subtotals.map((s, i) => s + extras[i]);
  if (shares.reduce((a, b) => a + b, 0) !== receiptTotal(r)) throw new Error('Shares do not add up to the total');
  return Object.fromEntries(people.map((p, i) => [p.id, shares[i]]));
}
