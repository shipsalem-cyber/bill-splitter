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

test.each(['TOTAL INC GST 40.00', 'TOTAL INC. VAT 40.00', 'Total (inc. GST) 40.00', 'Total with tax 40.00', 'Total w/ tax 40.00', 'Tax invoice total 40.00', 'Total inc service 40.00', 'T0TAL 40.00', 'TOTAL incl. 10% VAT 40.00', 'GRAND TOTAL 40.00'])('%s is the total', (line) => {
  expect(parse(line)).toEqual({ items: [], taxCents: 0, serviceCents: 0, discountCents: 0, printedTotalCents: 4000 });
});

test('totals of a part are not the receipt total', () => {
  expect(parse('Total VAT 20% 3.00', 'Service charge total 2.00', 'Total discount 1.00')).toEqual({ items: [], taxCents: 300, serviceCents: 200, discountCents: 100, printedTotalCents: null });
  expect(parse('TOTAL 40.00', 'Total excl. VAT 36.00', 'Total before tax 36.00', 'Taxable total 36.00', 'Total savings 5.00')).toEqual({ items: [], taxCents: 0, serviceCents: 0, discountCents: 0, printedTotalCents: 4000 });
});

test('food named tips is an item, and suggested tips are ignored', () => {
  expect(parse('Beef tips 14.00', 'Suggested tip 18% 7.20')).toMatchObject({ items: [{ name: 'Beef tips', cents: 1400 }], serviceCents: 0 });
  expect(parse('Tip 5.00').serviceCents).toBe(500);
  expect(parse('18% Gratuity 5.00').serviceCents).toBe(500);
});

test.each(['Pizza 18,00 €', 'Pizza 18.00€', 'Pizza 18.00 EUR', 'Pizza 18.00 kr', 'Pizza RM18.00', 'Pizza RM 18.00', 'Pizza R$18,00', 'Pizza €18.00', 'Pizza AU$ 18.00', 'Pizza SGD 18.00', 'Pizza 18,00 € A'])('%s has a price', (line) => {
  expect(parse(line).items).toEqual([{ name: 'Pizza', cents: 1800, quantity: 1, doubtful: false }]);
});

test('short words before a price stay in the name, and a minus works beside a currency sign', () => {
  expect(names(parse('Burger XL 14.00', 'VAT burger 2.00'))).toContain('Burger XL');
  expect(parse('VAT 3.00').taxCents).toBe(300);
  expect(parse('Promo -€2.00', 'Promo €-1.00', 'Promo 1.00- €').discountCents).toBe(400);
});

test('tax inside a total is still tax', () => {
  expect(parse('TOTAL 40.00', 'Total includes GST of 3.64')).toMatchObject({ taxCents: 364, printedTotalCents: 4000 });
  expect(parse('TOTAL 40.00', 'GST included in total 3.64')).toMatchObject({ taxCents: 364, printedTotalCents: 4000 });
});

test('a reading with prices that lost their names is not trusted, even when a cut-off subtotal adds up', () => {
  const cut = parse('18.50', '28.00', 'btot 46.50', 'Tax 3.50', 'TOTAL 50.00');
  const whole = parse('Pizza 18.50', 'Burger 28.00', 'Subtotal 46.50', 'Tax 3.50', 'TOTAL 50.00');
  expect(addsUp(cut)).toBe(false);
  expect(betterScan(cut, whole)).toBe(whole);
  expect(addsUp(whole)).toBe(true);
});

test('a total label and its amount can be on separate lines', () => {
  expect(parse('Tea 2.00', 'Tax 0.20', 'TOTAL', '2.20', 'Cash 5.00').printedTotalCents).toBe(220);
  expect(parse('Tea 2.00', '2.20', 'TOTAL', 'Thank you').printedTotalCents).toBe(220);
});

test('a lone total label never takes an amount that belongs to something else', () => {
  expect(parse('Item Price Total', 'Tea 2.00').printedTotalCents).toBeNull();
  expect(parse('Item Price Total', '2 x 1.00', 'Tea 2.00').printedTotalCents).toBeNull();
  expect(parse('Tea 2.00', 'TOTAL', 'Cash 5.00').printedTotalCents).toBeNull();
  expect(parse('Tea 2.00', 'TOTAL 2.00', 'Total', '9.00').printedTotalCents).toBe(200);
});

test('says when the only total found may be a subtotal', () => {
  expect(parse('Tea 2.00', 'Net amount 2.00').maybeSubtotal).toBe(true);
  expect(parse('Tea 2.00', 'Net amount 2.00', 'Total 2.20').maybeSubtotal).toBeUndefined();
});

test('a size is not a price with a tax letter', () => {
  expect(parse('Coke 1.25L').items).toEqual([]);
});

test('an unreadable last line that equals everything above it is the total, but needs checking', () => {
  const cut = (text: string) => ({ text, confidence: 50 });
  const r = parse('Tea 2.00', 'Cake 3.00', cut('ern A ANE 5.00'));
  expect(r).toMatchObject({ printedTotalCents: 500, maybeSubtotal: true });
  expect(r.items).toHaveLength(2);
  expect(addsUp(r)).toBe(false);
  // A clear line is an item, a different amount is not a total, and one item proves nothing
  expect(parse('Tea 2.00', 'Cake 3.00', 'Pizza 5.00').printedTotalCents).toBeNull();
  expect(parse('Tea 2.00', 'Cake 3.00', cut('ern A 5.10')).printedTotalCents).toBeNull();
  expect(parse('Tea 2.00', cut('ern A 2.00')).printedTotalCents).toBeNull();
});
