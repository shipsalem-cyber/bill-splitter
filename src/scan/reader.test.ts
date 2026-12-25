import type { ScanResult } from './parse';
import { readBest } from './reader';

const scan = (cents: number, total: number | null): ScanResult => ({
  items: [{ name: 'Tea', cents, quantity: 1, doubtful: false }], taxCents: 0, serviceCents: 0, discountCents: 0, printedTotalCents: total,
});

test('reads again only when the lines do not add up', async () => {
  const again = vi.fn(async () => scan(300, 300));
  expect(await readBest(async () => scan(200, 200), again)).toEqual(scan(200, 200));
  expect(again).not.toHaveBeenCalled();
  expect(await readBest(async () => scan(200, 300), again)).toEqual(scan(300, 300));
});

test('keeps the first reading when the second fails', async () => {
  expect(await readBest(async () => scan(200, 300), async () => { throw new Error('out of memory'); })).toEqual(scan(200, 300));
});
