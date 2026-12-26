import { allocate } from './money';
import { newReceipt, sharesOf } from './receipt';
import type { Cents, Person, Receipt } from './types';

/** Receipts from before 26 December 2026 listed every item. They are kept as a total and each person's amount. */
export interface OldReceipt {
  id: string;
  name: string;
  date: string;
  items: { cents: Cents | null; personIds: string[] }[];
  taxCents: Cents;
  taxIncluded: boolean;
  serviceCents: Cents;
  discountCents: Cents;
  printedTotalCents: Cents | null;
  mismatchAccepted: boolean;
  tip: { kind: 'none' } | { kind: 'percent'; percent: number } | { kind: 'amount'; cents: Cents };
  payerId: string | null;
  imageHash: string | null;
}

export function convertReceipt(r: OldReceipt, people: Person[]): Receipt {
  const items = r.items.reduce((sum, i) => sum + (i.cents ?? 0), 0);
  const beforeTip = items + (r.taxIncluded ? 0 : r.taxCents) + r.serviceCents - r.discountCents;
  const tip = r.tip.kind === 'amount' ? r.tip.cents : r.tip.kind === 'percent' ? Math.round((items * r.tip.percent) / 100) : 0;
  const base: Receipt = { ...newReceipt(r.date), id: r.id, name: r.name, payerId: r.payerId, imageHash: r.imageHash };

  const priced = r.items.length > 0 && items > 0 && r.items.every((i) => i.cents !== null);
  const matches = r.printedTotalCents === null || r.printedTotalCents === beforeTip || r.mismatchAccepted;
  const assigned = r.items.every((i) => i.personIds.length > 0 && i.personIds.every((id) => people.some((p) => p.id === id)));
  if (!priced || !matches || !assigned || r.discountCents > items) {
    const known = r.printedTotalCents ?? (priced && beforeTip + tip > 0 ? beforeTip + tip : null);
    return { ...base, totalCents: known, unsure: known !== null };
  }

  const subtotals = people.map(() => 0);
  r.items.forEach((item, index) => {
    const sharers = people.flatMap((p, i) => (item.personIds.includes(p.id) ? [i] : []));
    const start = index % sharers.length;
    const order = [...sharers.slice(start), ...sharers.slice(0, start)];
    allocate(item.cents!, order.map(() => 1)).forEach((c, k) => { subtotals[order[k]] += c; });
  });
  const extras = allocate(beforeTip - items + tip, subtotals);
  const shares = people.map((p, i) => ({ id: p.id, cents: subtotals[i] + extras[i] })).filter((s) => s.cents > 0);

  const equal: Receipt = { ...base, totalCents: beforeTip + tip, personIds: shares.map((s) => s.id) };
  const same = sharesOf(equal, people);
  if (same && shares.every((s) => same[s.id] === s.cents)) return equal;
  return { ...equal, fixed: Object.fromEntries(shares.map((s) => [s.id, s.cents])) };
}
