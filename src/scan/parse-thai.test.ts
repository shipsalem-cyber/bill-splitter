import { addsUp, parseReceiptLines } from './parse';

const parse = (...lines: string[]) => parseReceiptLines(lines.map((text) => ({ text, confidence: 95 })));
const NOTHING = { items: [], taxCents: 0, serviceCents: 0, discountCents: 0, printedTotalCents: null };

test('reads a typical Thai receipt', () => {
  const r = parse(
    'ร้านอาหารริมทะเล', 'ใบเสร็จรับเงิน', 'เวลา 19.45', 'ข้าวผัดกุ้ง      120.00', 'ต้มยํากุ้ง 180.00', '2 ส้มตำไทย 160.00',
    'ผัดผักรวม 80.00', 'รวมมิตร 40.00', 'โค้ก Coke 35.00', 'รวมเงิน 615.00', 'ส่วนลด 15.00', 'ค่าบริการ 10% 60.00',
    'ภาษีมูลค่าเพิ่ม 7% 46.20', 'ยอดรวมสุทธิ 706.20', 'เงินสด 1,000.00', 'เงินทอน 293.80', 'ขอบคุณค่ะ',
  );
  expect(r.items.map((i) => [i.name, i.cents, i.quantity])).toEqual([
    ['ข้าวผัดกุ้ง', 12000, 1], ['ต้มยำกุ้ง', 18000, 1], ['2 ส้มตำไทย', 16000, 2], ['ผัดผักรวม', 8000, 1], ['รวมมิตร', 4000, 1], ['โค้ก Coke', 3500, 1],
  ]);
  expect(r).toMatchObject({ taxCents: 4620, serviceCents: 6000, discountCents: 1500, printedTotalCents: 70620 });
  expect(addsUp(r)).toBe(true);
});

test.each(['รวมทั้งสิ้น 40.00', 'รวมทังสิน 40.00', 'ขอดรวมสุทธิ 40.00', 'ยอดสุทธิ (รวม VAT 7%) 40.00', 'รวมเงิน 40.00', 'รวม 40.00', 'รวม Total 40.00', 'ยอดรวมภาษีมูลค่าเพิ่ม 40.00', 'ยอดชำระ 40.00', 'จำนวนเงินรวมทั้งสิ้น 40.00 บาท', 'รวมเงิน ฿40.00', 'Net Total 40.00', 'NET AMOUNT 40.00'])('%s is the total', (line) => {
  expect(parse(line)).toEqual({ ...NOTHING, printedTotalCents: 4000 });
});

test('the final total wins over an earlier sum, in any order', () => {
  expect(parse('รวมเงิน 100.00', 'ยอดสุทธิ 117.70', 'รวม 100.00').printedTotalCents).toBe(11770);
});

test.each(['ยอดรวมก่อนภาษี 40.00', 'มูลค่าสินค้า 40.00', 'ราคาไม่รวม VAT 40.00', 'เงินสด 40.00', 'เงินทอน 40.00', 'บัตรเครดิต 40.00', 'รับเงิน 40.00'])('%s is ignored', (line) => {
  expect(parse(line)).toEqual(NOTHING);
});

test('tax and service in mixed Thai and English', () => {
  expect(parse('ภาษี/VAT 7% 3.00', 'Service Charge ค่าบริการ 2.00', 'VAT7% 1.00')).toMatchObject({ items: [], taxCents: 400, serviceCents: 200 });
});

test('prices written as 120.- are whole amounts', () => {
  expect(parse('ข้าวผัด 120.-', 'รวม 120.-')).toMatchObject({ items: [{ name: 'ข้าวผัด', cents: 12000 }], printedTotalCents: 12000 });
});

test('a Thai receipt with no decimals is read as whole baht', () => {
  const r = parse('ร้านป้าแดง', 'โทร 081 234 5678', 'โต๊ะ 5', 'วันที่ 26/12/2569', 'ข้าวผัดกุ้ง 120', '2 ส้มตำ 160', 'ปลาเผา 1,250', 'รวม 1,530');
  expect(r.items.map((i) => [i.name, i.cents, i.doubtful])).toEqual([['ข้าวผัดกุ้ง', 12000, false], ['2 ส้มตำ', 16000, false], ['ปลาเผา', 125000, false]]);
  expect(r.printedTotalCents).toBe(153000);
});

test('whole baht that do not add up are marked for checking', () => {
  expect(parse('ข้าวผัดกุ้ง 120', 'ส้มตำ 80', 'รวม 260').items.every((i) => i.doubtful)).toBe(true);
});

test('whole numbers are not prices when the receipt prints decimals, or is not Thai', () => {
  expect(parse('สมาชิก 1234', 'ข้าวผัด 120.00', 'รวม 120.00').items).toHaveLength(1);
  expect(parse('Table 12', 'Order 4412')).toEqual(NOTHING);
});

test('dishes that contain a receipt word stay items', () => {
  expect(parse('บาร์บีคิว 90.00', 'น้ำบริสุทธิ์ 15.00', 'เนื้อก้อน 60.00')).toMatchObject({ items: [{ cents: 9000 }, { cents: 1500 }, { cents: 6000 }], printedTotalCents: null });
  expect(parse('บาร์บีคิว 90', 'น้ำบริสุทธิ์ 15', 'คิว 12', 'รวม 105')).toMatchObject({ items: [{ cents: 9000 }, { cents: 1500 }], printedTotalCents: 10500 });
});
