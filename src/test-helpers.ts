import { newReceipt } from './receipt';
import type { Item, Person, Receipt, Trip } from './types';

export const ALI: Person = { id: 'ali', name: 'Ali' };
export const SARA: Person = { id: 'sara', name: 'Sara' };
export const OMAR: Person = { id: 'omar', name: 'Omar' };
export const PEOPLE = [ALI, SARA, OMAR];

let n = 0;
export function item(name: string, cents: number | null, personIds: string[], quantity = 1): Item {
  return { id: `i${n++}`, name, cents, personIds, quantity, doubtful: false };
}

export function receipt(over: Partial<Receipt> = {}): Receipt {
  return { ...newReceipt('2026-12-24'), ...over };
}

/** The 40.00 dinner from the design. */
export function dinner(over: Partial<Receipt> = {}): Receipt {
  return receipt({
    id: 'dinner', name: 'Dinner', payerId: 'omar', taxCents: 300, tip: { kind: 'amount', cents: 500 },
    items: [item('Pizza', 1800, ['ali', 'sara']), item('Burger', 1400, ['omar'])], ...over,
  });
}

export function lunch(over: Partial<Receipt> = {}): Receipt {
  return receipt({
    id: 'lunch', name: 'Lunch', date: '2026-12-25', payerId: 'ali',
    items: [item('Set menu', 3000, ['ali', 'sara', 'omar'])], ...over,
  });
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
  const items = Array.from({ length: r.int(1, 9) }, (_, i) => {
    const ids = people.filter(() => r.chance(0.5)).map((p) => p.id);
    return item(`Item ${i}`, r.int(1, 9999), ids.length ? ids : [people[r.int(0, people.length - 1)].id]);
  });
  const sum = items.reduce((a, i) => a + i.cents!, 0);
  return receipt({
    id: `r${n++}`, items, payerId: people[r.int(0, people.length - 1)].id,
    taxCents: r.int(0, 2000), taxIncluded: r.chance(0.3), serviceCents: r.chance(0.3) ? r.int(0, 900) : 0,
    discountCents: r.chance(0.3) ? r.int(0, sum) : 0,
    tip: r.chance(0.3) ? { kind: 'none' } : r.chance(0.5) ? { kind: 'percent', percent: r.int(1, 25) } : { kind: 'amount', cents: r.int(0, 3000) },
  });
}
