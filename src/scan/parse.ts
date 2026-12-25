import { CURRENCIES } from '../currencies';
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
const SYMBOL = String.raw`[A-Z]{0,3}\p{Sc}`;
const CODE = String.raw`(?:${CURRENCIES.join('|')}|RM|Rs\.?|[Kk]r\.?|zł|Fr\.?)`;
const BEFORE = String.raw`(?:${SYMBOL}\s?|${CODE}\s?)?`;
const AFTER = String.raw`(?:\s?${SYMBOL}|\s?${CODE})?`;
const DIGIT = String.raw`[\dOoIlSB]`;
/**
 * A price at the end of a line, including misread ones such as "3.5O" or "125.0", with an optional
 * currency on either side. A tax letter may follow it.
 */
const PRICE = new RegExp(
  String.raw`(?:^|[\s.:])(?<minus>-?)${BEFORE}(?<minus2>-?)(?<amount>${DIGIT}(?:${DIGIT}|[.,])*[.,]\s?${DIGIT}{2}|\d[\d.,]*[.,]\d)(?<minus3>-?)${AFTER}(?:\s+[A-Z*]{1,2}|\*)?$`,
  'u',
);
const DATE = /^\d{1,2}[.,]\d{1,2}[.,]\d{2}$/;

type Kind = 'ignore' | 'total' | 'tax' | 'service' | 'discount' | 'item';
/** Checked in order; the first match decides. Lines with the word "total" are handled first, by totalKind. */
const RULES: [Kind, RegExp][] = [
  ['ignore', /\bsub\s?-?tot|\b(cash|change|card|visa|mastercard|suggested|recommended)\b/i],
  ['tax', /\b(tax|vat|gst|hst|pst)\b/i],
  ['service', /\b(service|gratuity)\b|^[\W\d]*tips?\b/i],
  ['discount', /\b(discount|promo|coupon)\b/i],
  ['total', /\b(amount|balance) due\b/i],
];
/** "Total VAT" is a part; "Total inc VAT" is the total. A part names nothing but itself. */
const PARTS: [Kind, RegExp][] = [
  ['tax', /^(?=.*\b(tax|vat|gst|hst|pst)\b)(tax|vat|gst|hst|pst|sales|amount|\s)+$/i],
  ['service', /^(?=.*\b(service|gratuity|tips?)\b)(service|charge|gratuity|tips?|amount|\s)+$/i],
  ['discount', /^(?=.*\b(discounts?|promo|coupons?)\b)(discounts?|promo|coupons?|amount|\s)+$/i],
];
const TAX_WITHIN_TOTAL = /\b(tax|vat|gst|hst|pst)\b.*\bin(cl\w*)?\b.*\btotal\b|\btotal\s+(includes|contains)\b.*\b(tax|vat|gst|hst|pst)\b/i;
const NOT_FINAL = /\b(ex|exc|excl\w*|before|net|without|taxable|savings?|saved)\b|\bw\/o\b/i;

function totalKind(name: string): Kind {
  if (TAX_WITHIN_TOTAL.test(name)) return 'tax';
  if (NOT_FINAL.test(name)) return 'ignore';
  const rest = name.replace(/\btotal\b/gi, ' ').replace(/[^\p{L}/]+/gu, ' ').trim();
  return PARTS.find(([, words]) => words.test(rest))?.[0] ?? 'total';
}

function kindOf(name: string): Kind {
  // Digits inside a word are misread letters: "T0TAL", "tota1".
  const words = name.replace(/[\p{L}\d]*\p{L}[\p{L}\d]*/gu, (w) => w.replace(/0/g, 'o').replace(/1/g, 'l'));
  if (RULES[0][1].test(words)) return 'ignore';
  if (/\btotal\b/i.test(words)) return totalKind(words);
  return RULES.find(([, rule]) => rule.test(words))?.[0] ?? 'item';
}

export function parseReceiptLines(lines: OcrLine[]): ScanResult {
  const result: ScanResult = { items: [], taxCents: 0, serviceCents: 0, discountCents: 0, printedTotalCents: null };

  for (const line of lines) {
    const text = line.text.replace(/[−–—]/g, '-').trim();
    const match = PRICE.exec(text);
    const { amount = '', minus, minus2, minus3 } = match?.groups ?? {};
    if (!match || !/\d/.test(amount) || DATE.test(amount)) continue;
    const name = text.slice(0, match.index).replace(/[\s.:\-_]+$/, '').trim();
    if (!/\p{L}/u.test(name)) continue;

    const negative = Boolean(minus || minus2 || minus3);
    const cents = ONE_DECIMAL.test(amount) ? null : parseMoney(amount);
    let kind = kindOf(name);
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
