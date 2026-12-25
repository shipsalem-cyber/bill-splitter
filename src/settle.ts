import { formatMoney } from './money';
import { receiptProblems, receiptTotal, splitReceipt } from './receipt';
import type { Cents, Trip } from './types';

export interface Balance {
  personId: string;
  paid: Cents;
  share: Cents;
  /** Positive: is owed money. Negative: owes money. */
  balance: Cents;
  byReceipt: { receiptId: string; share: Cents }[];
}
export interface Payment { from: string; to: string; cents: Cents }
export interface Settlement { total: Cents; balances: Balance[]; payments: Payment[]; unfinishedIds: string[] }

export function settleTrip(trip: Trip): Settlement {
  const balances: Balance[] = trip.people.map((p) => ({ personId: p.id, paid: 0, share: 0, balance: 0, byReceipt: [] }));
  const unfinishedIds: string[] = [];
  let total = 0;

  for (const r of trip.receipts) {
    if (receiptProblems(r).length) {
      unfinishedIds.push(r.id);
      continue;
    }
    const shares = splitReceipt(r, trip.people);
    const cost = receiptTotal(r);
    total += cost;
    for (const b of balances) {
      if (b.personId === r.payerId) b.paid += cost;
      const share = shares[b.personId];
      b.share += share;
      if (share !== 0) b.byReceipt.push({ receiptId: r.id, share });
    }
  }
  for (const b of balances) b.balance = b.paid - b.share;
  if (balances.reduce((sum, b) => sum + b.balance, 0) !== 0) throw new Error('Trip balances do not add up to zero');

  return { total, balances, payments: matchPayments(balances), unfinishedIds };
}

/** Largest debt to largest credit, repeated. Each payment clears at least one person. */
function matchPayments(balances: Balance[]): Payment[] {
  const left = balances.map((b) => ({ id: b.personId, cents: b.balance }));
  const payments: Payment[] = [];
  for (;;) {
    const debtor = left.reduce((a, b) => (b.cents < a.cents ? b : a), left[0]);
    const creditor = left.reduce((a, b) => (b.cents > a.cents ? b : a), left[0]);
    if (!debtor || debtor.cents >= 0) return payments;
    const cents = Math.min(-debtor.cents, creditor.cents);
    payments.push({ from: debtor.id, to: creditor.id, cents });
    debtor.cents += cents;
    creditor.cents -= cents;
  }
}

export function settlementMessage(trip: Trip, s: Settlement): string {
  const name = (id: string) => trip.people.find((p) => p.id === id)?.name ?? '?';
  const lines = [`${trip.name}: ${formatMoney(s.total)}`];
  if (s.payments.length === 0) lines.push(s.unfinishedIds.length === trip.receipts.length ? 'Nothing to settle yet' : 'Everyone is settled up');
  for (const p of s.payments) lines.push(`${name(p.from)} pays ${name(p.to)} ${formatMoney(p.cents)}`);
  const n = s.unfinishedIds.length;
  if (n) lines.push(`${n} unfinished ${n === 1 ? 'receipt' : 'receipts'} not included`);
  return lines.join('\n');
}
