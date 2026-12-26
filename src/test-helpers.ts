import type { OldReceipt } from './legacy';
import { newReceipt } from './receipt';
import type { Person, Receipt, Trip } from './types';

export const ALI: Person = { id: 'ali', name: 'Ali' };
export const SARA: Person = { id: 'sara', name: 'Sara' };
export const OMAR: Person = { id: 'omar', name: 'Omar' };
export const PEOPLE = [ALI, SARA, OMAR];

let n = 0;
export function receipt(over: Partial<Receipt> = {}): Receipt {
  return { ...newReceipt('2026-12-24'), ...over };
}

/** The 40.00 dinner from the design. */
export function dinner(over: Partial<Receipt> = {}): Receipt {
  return receipt({ id: 'dinner', name: 'Dinner', totalCents: 4000, personIds: ['ali', 'sara', 'omar'], fixed: { omar: 1750 }, payerId: 'omar', ...over });
}

export function lunch(over: Partial<Receipt> = {}): Receipt {
  return receipt({ id: 'lunch', name: 'Lunch', date: '2026-12-25', totalCents: 3000, personIds: ['ali', 'sara', 'omar'], payerId: 'ali', ...over });
}

export function trip(over: Partial<Trip> = {}): Trip {
  return { id: 'trip', name: 'Beach weekend', currency: 'USD', people: PEOPLE, receipts: [dinner(), lunch()], updatedAt: 1, ...over };
}

/** Small seeded generator, so a failing random case can be repeated. */
export function seeded(seed: number) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)), chance: (p: number) => next() < p };
}

export function randomPeople(r: ReturnType<typeof seeded>): Person[] {
  return Array.from({ length: r.int(1, 7) }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
}

export function randomReceipt(r: ReturnType<typeof seeded>, people: Person[]): Receipt {
  const some = people.filter(() => r.chance(0.6)).map((p) => p.id);
  const personIds = some.length ? some : [people[r.int(0, people.length - 1)].id];
  const totalCents = r.int(1, 99999);
  const fixed: Record<string, number> = {};
  let left = totalCents;
  // The first person never gets a typed amount, so there is always someone to take the rest.
  for (const id of personIds.slice(1)) if (r.chance(0.4)) left -= fixed[id] = r.int(0, left);
  return receipt({ id: `r${n++}`, totalCents, personIds, fixed, payerId: people[r.int(0, people.length - 1)].id });
}

/** The same dinner as saved by the first version. */
export const line = (cents: number | null, personIds: string[]) => ({ id: 'i', name: 'x', cents, quantity: 1, personIds, doubtful: false });
export const old = (over: Partial<OldReceipt> = {}): OldReceipt => ({
  id: 'dinner', name: 'Dinner', date: '2026-12-24', payerId: 'omar', imageHash: 'abc',
  items: [line(1800, ['ali', 'sara']), line(1400, ['omar'])],
  taxCents: 300, taxIncluded: false, serviceCents: 0, discountCents: 0, printedTotalCents: 3500, mismatchAccepted: false, tip: { kind: 'amount', cents: 500 }, ...over,
});
