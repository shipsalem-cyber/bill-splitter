import { BackupError, makeBackup, readBackup, restoreBackup } from './backup';
import { deleteTrip, getTrip, listTrips, putTrip } from './storage';
import { dinner, item, receipt, trip } from './test-helpers';
import type { Trip } from './types';

beforeEach(async () => { for (const t of await listTrips()) await deleteTrip(t.id); });

const text = (over: object) => JSON.stringify({ app: 'bill-splitter', version: 1, trip: trip(), ...over });
const withReceipt = (r: object) => text({ trip: { ...trip(), receipts: [{ ...dinner(), ...r }] } });

test('a backup restores the trip exactly', () => {
  const t = trip({ receipts: [dinner(), receipt({ items: [item('?', null, [])] })] });
  const b = makeBackup(t);
  expect(b.filename).toBe('Beach weekend backup.json');
  expect(readBackup(b.text)).toEqual(t);
});

test('file names are safe', () => {
  expect(makeBackup(trip({ name: 'A/B: "x"' })).filename).toBe('A B x backup.json');
});

test.each([
  ['not JSON', 'hello'],
  ['another app', text({ app: 'other' })],
  ['a newer version', text({ version: 2 })],
  ['no trip', text({ trip: null })],
  ['part of a cent', withReceipt({ items: [item('a', 1.5, ['ali'])] })],
  ['a negative tax', withReceipt({ taxCents: -5 })],
  ['an unknown person on an item', withReceipt({ items: [item('a', 100, ['bob'])] })],
  ['an unknown payer', withReceipt({ payerId: 'bob' })],
  ['an unknown currency', text({ trip: trip({ currency: 'nope' }) })],
  ['the same person twice', text({ trip: { ...trip(), people: [...trip().people, trip().people[0]] } })],
  ['an unknown tip', withReceipt({ tip: { kind: 'huge' } })],
  ['an absurd quantity', withReceipt({ items: [item('a', 100, ['ali'], 1e9)] })],
  ['a missing name', text({ trip: { ...trip(), name: undefined } as unknown as Trip })],
])('rejects a file with %s', (_, bad) => {
  expect(() => readBackup(bad)).toThrow(BackupError);
});

test('restores over the existing trip or beside it', async () => {
  await putTrip(trip({ name: 'Old' }));
  const copy = await restoreBackup(trip(), 'copy');
  expect(copy.id).not.toBe('trip');
  expect(copy.name).toBe('Beach weekend (copy)');
  expect((await getTrip('trip'))?.name).toBe('Old');
  await restoreBackup(trip(), 'replace');
  expect((await getTrip('trip'))?.name).toBe('Beach weekend');
  expect(await listTrips()).toHaveLength(2);
});
