import { allocate } from './money';
import type { Cents, Person, Receipt } from './types';

export function newReceipt(date: string): Receipt {
  return { id: crypto.randomUUID(), name: '', date, totalCents: null, unsure: false, personIds: [], fixed: {}, payerId: null, imageHash: null };
}

export type Problem = 'no-total' | 'unsure' | 'no-sharers' | 'amounts' | 'no-payer';

/** What the typed amounts leave for everyone else. Negative when they are more than the total. */
export function leftToShare(r: Receipt): Cents {
  return r.personIds.reduce((left, id) => left - (r.fixed[id] ?? 0), r.totalCents ?? 0);
}

/** What still has to be done. An empty list means the receipt is finished. */
export function receiptProblems(r: Receipt): Problem[] {
  const problems: Problem[] = [];
  const hasTotal = r.totalCents !== null && r.totalCents > 0;
  if (!hasTotal) problems.push('no-total');
  else if (r.unsure) problems.push('unsure');
  if (r.personIds.length === 0) problems.push('no-sharers');
  else if (hasTotal) {
    const left = leftToShare(r);
    const everyoneTyped = r.personIds.every((id) => id in r.fixed);
    if (left < 0 || (everyoneTyped && left !== 0)) problems.push('amounts');
  }
  if (!r.payerId) problems.push('no-payer');
  return problems;
}

/** Each sharer's part of the total, in the order of the trip's people. Null while the amounts cannot work. */
export function sharesOf(r: Receipt, people: Person[]): Record<string, Cents> | null {
  if (receiptProblems(r).some((p) => p === 'no-total' || p === 'no-sharers' || p === 'amounts')) return null;
  const sharers = people.filter((p) => r.personIds.includes(p.id));
  if (sharers.length !== r.personIds.length) throw new Error('A receipt names someone who is not on the trip');
  const equal = sharers.filter((p) => !(p.id in r.fixed));
  const rest = allocate(leftToShare(r), equal.map(() => 1));
  return Object.fromEntries(sharers.map((p) => [p.id, r.fixed[p.id] ?? rest[equal.indexOf(p)]]));
}

/** Everyone's share in cents, zero for people who took no part. The shares always equal the total. */
export function splitReceipt(r: Receipt, people: Person[]): Record<string, Cents> {
  const problems = receiptProblems(r);
  if (problems.length) throw new Error(`Receipt is unfinished: ${problems.join(', ')}`);
  const shares = sharesOf(r, people)!;
  if (Object.values(shares).reduce((a, b) => a + b, 0) !== r.totalCents) throw new Error('Shares do not add up to the total');
  return Object.fromEntries(people.map((p) => [p.id, shares[p.id] ?? 0]));
}
