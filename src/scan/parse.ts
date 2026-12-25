import { parseMoney } from '../money';
import type { Cents } from '../types';

export interface OcrLine {
  text: string;
  /** 0-100 */
  confidence: number;
}

export interface ScanResult {
  items: { name: string; cents: Cents | null; quantity: number; doubtful: boolean }[];
  taxCents: Cents;
  serviceCents: Cents;
  discountCents: Cents;
  printedTotalCents: Cents | null;
}

/** True when every line has a price and together they match the printed total. */
export function addsUp(r: ScanResult): boolean {
  if (r.printedTotalCents === null || r.items.length === 0 || r.items.some((i) => i.cents === null)) return false;
  const beforeTax = r.items.reduce((sum, i) => sum + i.cents!, 0) + r.serviceCents - r.discountCents;
  return beforeTax === r.printedTotalCents || beforeTax + r.taxCents === r.printedTotalCents;
}

/** Of two readings of one photo, the one that adds up, or else the one with more clear lines. The first wins a tie. */
export function betterScan(a: ScanResult, b: ScanResult): ScanResult {
  const score = (r: ScanResult) =>
    (addsUp(r) ? 1000 : 0) + r.items.filter((i) => i.cents !== null && !i.doubtful).length + (r.printedTotalCents === null ? 0 : 1);
  return score(b) > score(a) ? b : a;
}

const ONE_DECIMAL = /[.,]\d$/;
const SURE = 70;
/** A price at the end of a line, including misread ones such as "3.5O" or "125.0". A tax letter may follow it. */
const PRICE = /(?:^|[\s.:])(-?(?:\p{Sc}\s?)?-?[\dOoIlSB][\dOoIlSB.,]*[.,]\s?[\dOoIlSB]{2}-?|\d[\d.,]*[.,]\d)(?:\s+[A-Z*]{1,2}|\*)?$/u;
const DATE = /^\d{1,2}[.,]\d{1,2}[.,]\d{2}$/;

type Kind = 'ignore' | 'total' | 'tax' | 'service' | 'discount' | 'item';
/** Checked in order; the first match decides. */
const RULES: [Kind, RegExp][] = [
  ['ignore', /\bsub\s?-?tot|\b(cash|change|card|visa|mastercard)\b/i],
  ['total', /\btotal\b.*\bincl(\.|uding|usive|uded)?(?=\W|$)/i],
  ['tax', /\b(tax|vat|gst)\b/i],
  ['service', /\b(service|gratuity|tips?)\b/i],
  ['discount', /\b(discount|promo|coupon)\b/i],
  ['total', /\btotal\b|\b(amount|balance) due\b/i],
];

export function parseReceiptLines(lines: OcrLine[]): ScanResult {
  const result: ScanResult = { items: [], taxCents: 0, serviceCents: 0, discountCents: 0, printedTotalCents: null };

  for (const line of lines) {
    const text = line.text.replace(/[−–—]/g, '-').trim();
    const match = PRICE.exec(text);
    if (!match || !/\d/.test(match[1]) || DATE.test(match[1])) continue;
    const name = text.slice(0, match.index).replace(/[\s.:\-_]+$/, '').trim();
    if (!/\p{L}/u.test(name)) continue;

    const negative = match[1].includes('-');
    const cents = ONE_DECIMAL.test(match[1]) ? null : parseMoney(match[1].replace(/-/g, ''));
    let kind = RULES.find(([, words]) => words.test(name))?.[0] ?? 'item';
    if (negative && kind === 'item') kind = 'discount';

    if (kind === 'ignore') continue;
    if (kind === 'total') result.printedTotalCents = cents;
    else if (kind === 'item' || cents === null) {
      const quantity = Number(/^(\d{1,2})\s*[xX×]?\s+\p{L}/u.exec(name)?.[1] ?? 1) || 1;
      result.items.push({ name, cents, quantity: kind === 'item' ? quantity : 1, doubtful: cents === null || line.confidence < SURE });
    } else if (kind === 'tax') result.taxCents += cents;
    else if (kind === 'service') result.serviceCents += cents;
    else result.discountCents += cents;
  }
  return result;
}
