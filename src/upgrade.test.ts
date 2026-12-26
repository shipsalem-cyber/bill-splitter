import { openDB } from 'idb';
import { getTrip, listTrips } from './storage';
import { PEOPLE, old } from './test-helpers';

test('trips saved by the first version are converted when the app opens', async () => {
  const db = await openDB('bill-splitter', 1, { upgrade: (d) => { d.createObjectStore('trips', { keyPath: 'id' }); } });
  const base = { name: 'Beach', currency: 'THB', people: PEOPLE, updatedAt: 5 };
  await db.put('trips', { ...base, id: 'a', receipts: [old(), old({ id: 'open', payerId: null, printedTotalCents: null })] });
  await db.put('trips', { ...base, id: 'b', receipts: [] });
  db.close();
  expect((await listTrips()).map((t) => t.id).sort()).toEqual(['a', 'b']);
  const t = (await getTrip('a'))!;
  expect(t).toMatchObject({ name: 'Beach', currency: 'THB', people: PEOPLE, updatedAt: 5 });
  expect(t.receipts[0]).toMatchObject({ totalCents: 4000, fixed: { ali: 1125, sara: 1125, omar: 1750 }, payerId: 'omar' });
  expect(t.receipts[1]).toMatchObject({ id: 'open', totalCents: 4000, payerId: null });
  expect(t.receipts[0]).not.toHaveProperty('items');
});
