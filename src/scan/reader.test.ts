import type { ScanResult } from './parse';
import { readTotal } from './reader';

const scan = (cents: number, total: number | null): ScanResult => ({
  items: [{ name: 'Tea', cents, quantity: 1, doubtful: false }], taxCents: 0, serviceCents: 0, discountCents: 0, printedTotalCents: total,
});
const read = (a: ScanResult, b: ScanResult | Error) => readTotal([async () => a, async () => { if (b instanceof Error) throw b; return b; }]);

test('a total that the items add up to is sure, without a second reading', async () => {
  const again = vi.fn();
  expect(await readTotal([async () => scan(200, 200), again])).toEqual({ totalCents: 200, sure: true });
  expect(again).not.toHaveBeenCalled();
});

test('a second reading can confirm or replace the total', async () => {
  expect(await read(scan(200, 300), scan(300, 300))).toEqual({ totalCents: 300, sure: true });
  expect(await read(scan(200, 900), scan(300, 300))).toEqual({ totalCents: 300, sure: true });
  expect(await read(scan(1, 300), scan(2, 300))).toEqual({ totalCents: 300, sure: true });
});

test('an unconfirmed total is kept but not sure', async () => {
  expect(await read(scan(200, 900), scan(200, 300))).toMatchObject({ sure: false });
  expect(await read(scan(200, 300), new Error('out of memory'))).toEqual({ totalCents: 300, sure: false });
  expect(await read(scan(200, null), scan(200, 300))).toEqual({ totalCents: 300, sure: false });
  expect(await read(scan(200, null), scan(200, null))).toEqual({ totalCents: null, sure: false });
});

test('a subtotal read twice is not a confirmed total', async () => {
  const sub: ScanResult = { ...scan(1, 300), maybeSubtotal: true };
  expect(await read(sub, sub)).toEqual({ totalCents: 300, sure: false });
  expect(await read(sub, scan(1, 330))).toEqual({ totalCents: 330, sure: false });
});

test('a third reading is tried only when two did not settle it', async () => {
  const third = vi.fn(async () => scan(300, 300));
  expect(await readTotal([async () => scan(200, null), async () => scan(200, null), third])).toEqual({ totalCents: 300, sure: true });
  expect(await readTotal([async () => scan(1, 300), async () => scan(2, 300), third])).toEqual({ totalCents: 300, sure: true });
  expect(third).toHaveBeenCalledTimes(1);
});
