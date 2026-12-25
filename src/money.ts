import type { Cents } from './types';

const PLAIN = /^(\d+)(?:[.,](\d{1,2}))?$/;
const GROUPED_COMMA = /^(\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/;
const GROUPED_DOT = /^(\d{1,3}(?:\.\d{3})+),(\d{1,2})$/;

/** Reads "3.50", "3,50", "$1,234.50" or "1.234,50". Anything unclear is null, never a guess. */
export function parseMoney(text: string): Cents | null {
  let t = text.replace(/[\s\p{Sc}]/gu, '');
  const negative = t.startsWith('-');
  if (negative) t = t.slice(1);
  const m = PLAIN.exec(t) ?? GROUPED_COMMA.exec(t) ?? GROUPED_DOT.exec(t);
  if (!m) return null;
  const cents = Number(m[1].replace(/\D/g, '')) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) return null;
  return negative && cents > 0 ? -cents : cents;
}

export function formatMoney(cents: Cents, currency?: string): string {
  const abs = Math.abs(cents);
  if (currency) {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(cents / 100);
  }
  return `${cents < 0 ? '-' : ''}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/** Splits an amount by weight. Leftover cents go to the largest remainders, ties to the earlier entry. */
export function allocate(amount: Cents, weights: number[]): Cents[] {
  const total = weights.reduce((a, b) => a + b, 0);
  if (amount === 0) return weights.map(() => 0);
  if (total <= 0) throw new Error('Nothing to allocate against');
  const sign = Math.sign(amount);
  const abs = Math.abs(amount);
  const result = weights.map((w) => Math.floor((abs * w) / total));
  const remainders = weights.map((w, i) => ({ i, rest: (abs * w) % total }));
  const left = abs - result.reduce((a, b) => a + b, 0);
  remainders.sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { i } of remainders.slice(0, left)) result[i] += 1;
  return result.map((c) => (c === 0 ? 0 : c * sign));
}
