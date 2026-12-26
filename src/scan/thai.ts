/** 'sum' may be a subtotal or the total: it counts only when no final total is printed. */
export type ThaiKind = 'ignore' | 'total' | 'sum' | 'tax' | 'service' | 'discount';

export const hasThai = (text: string) => /\p{Script=Thai}/u.test(text);

/** Joins the vowel in "ต้มยำ", which the reader returns in two pieces, and turns Thai digits into 0-9. */
export function tidyThai(text: string): string {
  return text
    .replace(/\u0E4D([\u0E48-\u0E4B]?)\u0E32/g, '$1\u0E33')
    .replace(/[\u0E50-\u0E59]/g, (d) => String(d.charCodeAt(0) - 0x0e50));
}

/**
 * Tone marks are the part most often misread, so words are compared without them, or spaces and signs.
 * "บริสุทธิ์" (pure) is taken out because it contains the word for a net total.
 */
const plain = (text: string) => text.replace(/[\u0E47-\u0E4E]/g, '').replace(/[^\p{L}\p{M}]/gu, '').replace(/บริสุทธิ/g, '').toLowerCase();

const w = (...words: string[]) => words.map(plain).join('|');
const TAX = w('ภาษี', 'vat');
const FINAL = w('สุทธิ', 'ทั้งสิ้น');
/** Checked in order; the first match decides. */
const RULES: [ThaiKind, RegExp][] = [
  ['ignore', new RegExp(w('ก่อนภาษี', 'ก่อนvat', 'ก่อนหัก', 'ก่อนลด', 'ก่อนส่วนลด', 'ไม่รวม', 'มูลค่าสินค้า', 'ยกเว้นภาษี', 'หลังหัก', 'หลังส่วนลด', 'รวมย่อย', 'ยอดย่อย'))],
  ['ignore', new RegExp(w('เงินสด', 'เงินทอน', 'บัตรเครดิต', 'บัตรเดบิต', 'รับเงิน', 'พร้อมเพย์', 'คะแนน', 'เวลา', 'วันที่') + `|^${plain('ทอน')}$`)],
  ['discount', new RegExp(w('ส่วนลด', 'คูปอง'))],
  ['service', new RegExp(w('ค่าบริการ', 'เซอร์วิส') + `|^${plain('ทิป')}`)],
  // "ภาษี" alone is the tax; after a word for the total it only says that tax is included.
  ['tax', new RegExp(`^(?!.*(${w('รวม')}|${FINAL}).*(${TAX})).*(${plain('ภาษี')})`)],
  ['total', new RegExp(`${FINAL}|${w('ยอดชำระ', 'ยอดที่ต้องชำระ', 'ยอดเงินที่ชำระ')}`)],
  // Anchored, because dishes use the same word: "ผัดผักรวม" is mixed vegetables, "รวมมิตร" a dessert.
  ['sum', new RegExp(`^(${w('ยอด', 'ขอด', 'ราคา', 'จำนวน')})?(${w('เงิน')})?${w('รวม')}(${w('เงิน', 'ยอด', 'ราคา', 'เป็นเงิน', 'จำนวนเงิน', 'ค่าอาหาร', 'สินค้า')}|total)?$`)],
  ['sum', new RegExp(`^(${w('ยอด', 'ราคา')})?${w('รวม')}(${TAX})`)],
];

export function thaiKind(name: string): ThaiKind | null {
  if (!hasThai(name)) return null;
  const words = plain(name);
  return RULES.find(([, rule]) => rule.test(words))?.[0] ?? null;
}

const NOT_AN_ITEM = new RegExp(w('โต๊ะ', 'โทร', 'เลขที่', 'หมายเลข', 'ใบเสร็จ', 'บิล', 'พนักงาน', 'สาขา', 'ลูกค้า', 'สมาชิก', 'รหัส', 'จำนวน') + `|^${plain('คิว')}`);
const WHOLE = /^(.*\S)\s+((?:\d{1,3}(?:,\d{3})+|\d{1,5}))(\s*(?:บาท|฿|-))?$/u;

/** Many small shops print no decimals. Turns "ข้าวผัด 120" into "ข้าวผัด 120.00"; leaves other lines alone. */
export function addDecimals(text: string): string {
  const match = WHOLE.exec(text);
  if (!match || !hasThai(match[1]) || /\d\s*$/.test(match[1])) return text;
  if (NOT_AN_ITEM.test(plain(match[1])) && !['total', 'sum'].includes(thaiKind(match[1]) ?? '')) return text;
  return `${match[1]} ${match[2]}.00`;
}
