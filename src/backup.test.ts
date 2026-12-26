import { BackupError, makeBackup, readBackup, restoreBackup } from './backup';
import { deleteTrip, getPhoto, getTrip, listTrips, putTrip } from './storage';
import { dinner, old, receipt, trip } from './test-helpers';
import type { Trip } from './types';

beforeEach(async () => { for (const t of await listTrips()) await deleteTrip(t.id); });

const text = (over: object) => JSON.stringify({ app: 'bill-splitter', version: 2, trip: trip(), photos: {}, ...over });
const withReceipt = (r: object) => text({ trip: { ...trip(), receipts: [{ ...dinner(), ...r }] } });
const withOld = (r: object) => text({ version: 1, photos: undefined, trip: { ...trip(), receipts: [{ ...old(), ...r }] } });
const photo = new Blob([new Uint8Array(100_000).map((_, i) => i % 256)], { type: 'image/jpeg' });
const bytes = async (b: Blob | null) => Array.from(new Uint8Array(await b!.arrayBuffer()));

test('a backup restores the trip and its photos exactly', async () => {
  const t = trip({ receipts: [dinner(), receipt({ unsure: true, totalCents: 5 })] });
  const b = await makeBackup(t, { dinner: photo });
  expect(b.filename).toBe('Beach weekend backup.json');
  const back = readBackup(b.text);
  expect(back.trip).toEqual(t);
  expect(await bytes(back.photos.dinner)).toEqual(await bytes(photo));
});

test('a backup from the first version is converted', () => {
  const { trip: t, photos } = readBackup(withOld({}));
  expect(t.receipts[0]).toMatchObject({ totalCents: 4000, fixed: { ali: 1125, sara: 1125, omar: 1750 } });
  expect(photos).toEqual({});
});

test('file names are safe', async () => {
  expect((await makeBackup(trip({ name: 'A/B: "x"' }))).filename).toBe('A B x backup.json');
});

test.each([
  ['not JSON', 'hello'],
  ['another app', text({ app: 'other' })],
  ['a newer version', text({ version: 3 })],
  ['no trip', text({ trip: null })],
  ['part of a cent', withReceipt({ totalCents: 1.5 })],
  ['a negative total', withReceipt({ totalCents: -5 })],
  ['an unknown person', withReceipt({ personIds: ['bob'] })],
  ['a person listed twice', withReceipt({ personIds: ['ali', 'ali'] })],
  ['an amount for someone not on the receipt', withReceipt({ personIds: ['ali'], fixed: { omar: 5 } })],
  ['an unknown payer', withReceipt({ payerId: 'bob' })],
  ['an unknown currency', text({ trip: trip({ currency: 'nope' }) })],
  ['the same person twice', text({ trip: { ...trip(), people: [...trip().people, trip().people[0]] } })],
  ['a missing name', text({ trip: { ...trip(), name: undefined } as unknown as Trip })],
  ['a photo of no receipt', text({ photos: { nope: 'AAAA' } })],
  ['a damaged photo', text({ photos: { dinner: '*' } })],
  ['an unknown tip in an old receipt', withOld({ tip: { kind: 'huge' } })],
  ['an unknown person in an old receipt', withOld({ items: [{ cents: 5, personIds: ['bob'] }] })],
])('rejects a file with %s', (_, bad) => {
  expect(() => readBackup(bad)).toThrow(BackupError);
});

test('restores over the existing trip or beside it, each with its own photos', async () => {
  await putTrip(trip({ name: 'Old' }));
  const backup = { trip: trip(), photos: { dinner: photo } };
  const copy = await restoreBackup(backup, 'copy');
  expect(copy.id).not.toBe('trip');
  expect(copy.name).toBe('Beach weekend (copy)');
  expect((await getTrip('trip'))?.name).toBe('Old');
  expect(await getPhoto('dinner')).toBeNull();
  await restoreBackup(backup, 'replace');
  expect((await getTrip('trip'))?.name).toBe('Beach weekend');
  expect(await listTrips()).toHaveLength(2);
  await deleteTrip('trip');
  expect(await getPhoto('dinner')).toBeNull();
  expect(await getPhoto(copy.receipts[0].id)).not.toBeNull();
});
