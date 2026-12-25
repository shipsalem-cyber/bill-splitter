import { allocate, formatMoney, parseMoney } from './money';

test.each([
  ['3.50', 350], ['3,50', 350], ['$1,234.50', 123450], ['1.234,50', 123450], ['7', 700], ['-2.00', -200],
  ['1,234', 123400], ['3.5', 350], ['3.5O', null], ['', null], ['3.505', null], ['.', null], ['1,23,4.50', null],
])('parseMoney(%j) is %j', (text, cents) => expect(parseMoney(text)).toBe(cents));

test('formats cents with two decimals', () => {
  expect(formatMoney(1125)).toBe('11.25');
  expect(formatMoney(5)).toBe('0.05');
  expect(formatMoney(-200)).toBe('-2.00');
  expect(formatMoney(1125, 'USD')).toContain('11.25');
});

test('allocates by weight without losing a cent', () => {
  expect(allocate(800, [900, 900, 1400])).toEqual([225, 225, 350]);
  expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
  expect(allocate(-100, [1, 1, 1])).toEqual([-34, -33, -33]);
  expect(allocate(0, [0, 0])).toEqual([0, 0]);
});

test('refuses to allocate money to nobody', () => {
  expect(() => allocate(100, [0, 0])).toThrow();
});
