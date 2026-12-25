import { addsUp, betterScan, parseReceiptLines, type OcrLine } from './parse';

const parse = (...lines: (string | OcrLine)[]) => parseReceiptLines(lines.map((l) => (typeof l === 'string' ? { text: l, confidence: 95 } : l)));
const names = (r: ReturnType<typeof parse>) => r.items.map((i) => i.name);

test('reads a typical receipt', () => {
  const r = parse('BEACH CAFE', 'Pizza 18.00', '2 Burger 28.00', 'C0ke 3.5O', 'Subtotal 46.00', 'Tax 3.00', 'TOTAL 52.50');
  expect(r.items).toEqual([
    { name: 'Pizza', cents: 1800, quantity: 1, doubtful: false },
    { name: '2 Burger', cents: 2800, quantity: 2, doubtful: false },
    { name: 'C0ke', cents: null, quantity: 1, doubtful: true },
  ]);
  expect([r.taxCents, r.printedTotalCents]).toEqual([300, 5250]);
});

test('a total that includes tax is the total', () => {
  expect(parse('TOTAL INCL. VAT 40.00')).toMatchObject({ printedTotalCents: 4000, taxCents: 0, items: [] });
  expect(parse('TOTAL TAX 3.00')).toMatchObject({ printedTotalCents: null, taxCents: 300, items: [] });
});

test('several taxes are added together', () => {
  expect(parse('State Tax 2.00', 'City Tax 1.50').taxCents).toBe(350);
});

test('negative lines are discounts, not items', () => {
  expect(parse('Promo -2.00', 'Loyalty 2.00-', 'Discount 1.00')).toMatchObject({ discountCents: 500, items: [] });
});

test('service, gratuity and tips are service charges', () => {
  expect(parse('Service 10% 4.00', 'Gratuity 1.00')).toMatchObject({ serviceCents: 500, items: [] });
});

test('the last total wins, and payment lines are ignored', () => {
  expect(parse('Total 40.00', 'Amount due 45.00', 'VISA 45.00', 'Cash 50.00', 'Change 5.00')).toMatchObject({ printedTotalCents: 4500, items: [] });
});

test('accepts decimal commas, currency signs and trailing tax letters', () => {
  const r = parse('Soup 4,50', 'Tea $2.00', 'Fish 12.00 A', 'Steak ..... 1,024.00');
  expect(r.items.map((i) => [i.name, i.cents])).toEqual([['Soup', 450], ['Tea', 200], ['Fish', 1200], ['Steak', 102400]]);
});

test('ignores lines that are not prices', () => {
  expect(parse('Tel 555 0199', '25/12/2026', '25.12.2026', '25.12.26', 'Table 4', '19:45', '', '12.00').items).toEqual([]);
});

test('words that only contain a keyword are still items', () => {
  expect(names(parse('Taxi ride 9.00', 'Cardamom tea 3.00', 'Tiple 2.00', 'Cashew bowl 8.00'))).toEqual(['Taxi ride', 'Cardamom tea', 'Tiple', 'Cashew bowl']);
});

test('reads quantities', () => {
  expect(parse('3x Tea 6.00', '2 x Cake 9.00', '12 Wings 14.00').items.map((i) => i.quantity)).toEqual([3, 2, 12]);
});

test('a line the reader was unsure of keeps its price but is marked', () => {
  expect(parse({ text: 'Tea 2.00', confidence: 40 }).items).toEqual([{ name: 'Tea', cents: 200, quantity: 1, doubtful: true }]);
});

test('an unclear total is left empty, and an unclear tax is shown as a line to check', () => {
  const r = parse('TOTAL 5O.00', 'Tax 3.O0');
  expect(r.printedTotalCents).toBeNull();
  expect(r.taxCents).toBe(0);
  expect(r.items).toEqual([{ name: 'Tax', cents: null, quantity: 1, doubtful: true }]);
});

test('a dash before the price is not a minus sign', () => {
  expect(parse('Tea - 2.00').items).toEqual([{ name: 'Tea', cents: 200, quantity: 1, doubtful: false }]);
});

test('dates with a label are not items', () => {
  expect(parse('Date 25.12.26').items).toEqual([]);
});

test('a slightly misread subtotal is still not an item', () => {
  expect(parse('Subtota] 71.24', 'Sub-tota1 71.24').items).toEqual([]);
});

test('knows when a scan adds up to its total, with tax added or included', () => {
  expect(addsUp(parse('Tea 2.00', 'Tax 0.50', 'TOTAL 2.50'))).toBe(true);
  expect(addsUp(parse('Tea 2.00', 'Tax 0.50', 'TOTAL 2.00'))).toBe(true);
  expect(addsUp(parse('Tea 2.00', 'Service 1.00', 'Promo -0.50', 'TOTAL 2.50'))).toBe(true);
  expect(addsUp(parse('Tea 2.00', 'TOTAL 9.00'))).toBe(false);
  expect(addsUp(parse('Tea 2.00'))).toBe(false);
  expect(addsUp(parse('Tea 2.00', 'Coke 3.5O', 'TOTAL 2.00'))).toBe(false);
  expect(addsUp(parse('TOTAL 0.00'))).toBe(false);
});

test('keeps the scan that adds up, or else the one with more clear lines', () => {
  const right = parse('Tea 2.00', 'TOTAL 2.00');
  const longer = parse('Tea 2.00', 'Cake 3.00', 'Soup 4.00', 'TOTAL 2.00');
  expect(betterScan(longer, right)).toBe(right);
  expect(betterScan(right, longer)).toBe(right);
  const few = parse('Tea 2.00', 'Cake 3.O0', 'Soup 4.O0');
  const more = parse('Tea 2.00', 'Cake 3.00');
  expect(betterScan(few, more)).toBe(more);
  expect(betterScan(few, parse())).toBe(few);
});

test('a price misread with one decimal is kept as an unclear line, not dropped or guessed', () => {
  const { items } = parse('Caesar salad 1252.5', 'Tea 2.00', 'Tel 555 0199', '12 Sea Road');
  expect(items).toEqual([
    { name: 'Caesar salad', cents: null, quantity: 1, doubtful: true },
    { name: 'Tea', cents: 200, quantity: 1, doubtful: false },
  ]);
});
