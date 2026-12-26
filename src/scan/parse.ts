import { CURRENCIES } from '../currencies';
import { parseMoney } from '../money';
import type { Cents } from '../types';
import { addDecimals, hasThai, thaiKind, tidyThai, tidyThaiPrice } from './thai';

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
  /** Set when prices were found with no name beside them, a sign that part of the photo was not read */
  namesLost?: boolean;
  /** Set when no line was clearly the final total, so tax or service may be missing from it */
  maybeSubtotal?: boolean;
  /** Set when the total had no readable label and was recognized only because it equals the items */
  unlabelled?: boolean;
}

/** True when every line has a name and a price, and together they match the printed total. */
export function addsUp(r: ScanResult): boolean {
  if (r.namesLost || r.unlabelled || r.printedTotalCents === null || r.items.length === 0 || r.items.some((i) => i.cents === null)) return false;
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
const CODE = String.raw`(?:${CURRENCIES.join('|')}|RM|Rs\.?|[Kk]r\.?|zł|Fr\.?|บาท)`;
const BEFORE = String.raw`(?:${SYMBOL}\s?|${CODE}\s?)?`;
const AFTER = String.raw`(?:\s?${SYMBOL}|\s?${CODE})?`;
const DIGIT = String.raw`[\dOoIlSB]`;
/**
 * A price at the end of a line, including misread ones such as "3.5O" or "125.0", with an optional
 * currency on either side. A tax letter may follow it, but not one that is
 * also a unit, as in "1.25L".
 */
const PRICE = new RegExp(
  String.raw`(?:^|[\s.:])(?<minus>-?)${BEFORE}(?<minus2>-?)(?<amount>${DIGIT}(?:${DIGIT}|[.,])*[.,]\s?${DIGIT}{2}|\d[\d.,]*[.,]\d)(?<minus3>-?)${AFTER}(?:\s+[A-Z*]{1,2}|[*ABCENTVXZ])?$`,
  'u',
);
const DATE = /^\d{1,2}[.,]\d{1,2}[.,]\d{2}$/;

/** 'sum' may be a subtotal or the total: it counts only when no final total is printed. */
type Kind = 'ignore' | 'total' | 'sum' | 'tax' | 'service' | 'discount' | 'item';
/** Checked in order; the first match decides. Lines with the word "total" are handled first, by totalKind. */
const RULES: [Kind, RegExp][] = [
  ['ignore', /\bsub\s?-?tot|\b(cash|change|card|visa|mastercard|wallet|true\s?money|prompt\s?pay|suggested|recommended)\b/i],
  ['tax', /\b(tax|vat|gst|hst|pst)(\b|\d)/i],
  ['service', /\b(service|gratuity)\b|^[\W\d]*tips?\b/i],
  ['discount', /\b(discount|promo|coupon)\b/i],
  ['total', /\b(amount|balance) due\b/i],
  ['sum', /^net amount$/i],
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
  if (/^net total$/i.test(name)) return 'sum';
  if (TAX_WITHIN_TOTAL.test(name)) return 'tax';
  if (NOT_FINAL.test(name)) return 'ignore';
  const rest = name.replace(/\btotal\b/gi, ' ').replace(/[^\p{L}/]+/gu, ' ').trim();
  return PARTS.find(([, words]) => words.test(rest))?.[0] ?? 'total';
}

function kindOf(name: string): Kind {
  // Digits inside a word are misread letters: "T0TAL", "tota1".
  const words = name.replace(/[\p{L}\d]*\p{L}[\p{L}\d]*/gu, (w) => w.replace(/0/g, 'o').replace(/1/g, 'l'));
  if (RULES[0][1].test(words)) return 'ignore';
  const thai = thaiKind(name);
  if (thai) return thai;
  if (/\btotal\b/i.test(words)) return totalKind(words);
  return RULES.find(([, rule]) => rule.test(words))?.[0] ?? 'item';
}

export function parseReceiptLines(lines: OcrLine[]): ScanResult {
  const tidy = lines.map((l) => ({ ...l, text: tidyThaiPrice(tidyThai(l.text).replace(/[−–—]/g, '-').replace(/\s+/g, ' ').replace(/(\d)[.,]-+(?=\s|$)/g, '$1.00').trim()) }));
  const result = parseLines(tidy);
  if (result.items.length > 0 || result.printedTotalCents !== null || !tidy.some((l) => hasThai(l.text))) return result;
  const whole = parseLines(tidy.map((l) => ({ ...l, text: addDecimals(l.text) })));
  // Any whole number can look like a price, so only a matching total makes these lines certain.
  return addsUp(whole) ? whole : { ...whole, items: whole.items.map((i) => ({ ...i, doubtful: true })) };
}

function centsOf(amount: string): Cents | null {
  if (ONE_DECIMAL.test(amount)) return null;
  // "3.424.00" can only be 3,424.00 with its comma misread.
  return parseMoney(/^\d{1,3}(?:[.,]\d{3})+[.,]\d{2}$/.test(amount) ? `${amount.slice(0, -3).replace(/[.,]/g, '')}.${amount.slice(-2)}` : amount);
}

function parseLines(lines: OcrLine[]): ScanResult {
  const result: ScanResult = { items: [], taxCents: 0, serviceCents: 0, discountCents: 0, printedTotalCents: null };
  let final: Cents | null | undefined;
  let sum: Cents | null = null;

  // An amount with no real name beside it, by line, and lines that say "total" with no amount.
  const loose = new Map<number, { cents: Cents; item?: ScanResult['items'][number] }>();
  const labels: number[] = [];

  for (const [index, { text, confidence }] of lines.entries()) {
    const match = PRICE.exec(text);
    const { amount = '', minus, minus2, minus3 } = match?.groups ?? {};
    if (!match || !/\d/.test(amount) || DATE.test(amount)) {
      if (!match && kindOf(text) === 'total') labels.push(index);
      continue;
    }
    const name = text.slice(0, match.index).replace(/[\s.:\-_]+$/, '').trim();
    if (!/\p{L}/u.test(name)) {
      result.namesLost = true;
      const cents = centsOf(amount);
      if (cents !== null && !/[\p{L}\p{N}]/u.test(name)) loose.set(index, { cents });
      continue;
    }

    const negative = Boolean(minus || minus2 || minus3);
    const cents = centsOf(amount);
    let kind = kindOf(name);
    if (negative && kind === 'item') kind = 'discount';

    if (kind === 'ignore') continue;
    if (kind === 'total') final = cents;
    else if (kind === 'sum') sum = Math.max(sum ?? 0, cents ?? 0) || null;
    else if (kind === 'item' || cents === null) {
      const quantity = Number(/^(\d{1,2})\s*[xX×]?\s+\p{L}/u.exec(name)?.[1] ?? 1) || 1;
      result.items.push({ name, cents, quantity: kind === 'item' ? quantity : 1, doubtful: cents === null || confidence < SURE });
      if (kind === 'item' && cents !== null && /^\P{N}{1,3}$/u.test(name) && name.replace(/\P{L}/gu, '').length === 1) loose.set(index, { cents, item: result.items.at(-1) });
    } else if (kind === 'tax') result.taxCents += cents;
    else if (kind === 'service') result.serviceCents += cents;
    else result.discountCents += cents;
  }
  if (final === undefined) {
    // Tall or uneven rows are read as two lines, with the label above or below its amount.
    const label = labels.findLast((i) => loose.has(i + 1) || loose.has(i - 1));
    const found = label === undefined ? undefined : (loose.get(label + 1) ?? loose.get(label - 1));
    if (found) {
      final = found.cents;
      result.items = result.items.filter((i) => i !== found.item);
    }
  }
  const last = result.items.at(-1);
  if (final === undefined && sum === null && last?.doubtful && last.cents) {
    const above = result.items.slice(0, -1);
    if (above.filter((i) => i.cents).length > 1 && above.reduce((total, i) => total + (i.cents ?? 0), 0) === last.cents) {
      sum = last.cents;
      result.items = above;
      result.unlabelled = true;
    }
  }
  result.printedTotalCents = final === undefined ? sum : final;
  if (final === undefined && sum !== null) result.maybeSubtotal = true;
  return result;
}
