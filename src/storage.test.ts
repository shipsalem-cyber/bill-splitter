import { SaveError, addPerson, addReceipt, canRemovePerson, createTrip, deleteReceipt, deleteTrip, getPhoto, getTrip, listTrips, putTrip, updateTrip } from './storage';
import { dinner, lunch, trip } from './test-helpers';

beforeEach(async () => { for (const t of await listTrips()) await deleteTrip(t.id); });

const input = { name: ' Beach ', currency: 'USD', people: ['Ali ', 'Sara'] };

test('creates, reads, lists and deletes trips', async () => {
  const t = await createTrip(input);
  expect(t.name).toBe('Beach');
  expect(t.people.map((p) => p.name)).toEqual(['Ali', 'Sara']);
  expect(await getTrip(t.id)).toEqual(t);
  await putTrip(trip({ id: 'older', updatedAt: 5 }));
  expect((await listTrips()).map((x) => x.id)).toEqual([t.id, 'older']);
  await deleteTrip(t.id);
  expect(await getTrip(t.id)).toBeNull();
});

test.each([
  [{ ...input, name: '  ' }, /name/i],
  [{ ...input, people: ['Ali', ' '] }, /name/i],
  [{ ...input, people: ['Ali', 'ali '] }, /two people/i],
  [{ ...input, people: [] }, /at least one/i],
])('rejects invalid trips %#', async (bad, message) => {
  await expect(createTrip(bad)).rejects.toThrow(message);
  expect(await listTrips()).toEqual([]);
});

test('changes a trip and records when', async () => {
  await putTrip(trip({ updatedAt: 1 }));
  const changed = await updateTrip('trip', (t) => ({ ...t, name: 'New' }));
  expect(changed?.name).toBe('New');
  expect(changed!.updatedAt).toBeGreaterThan(1);
  expect(await getTrip('trip')).toEqual(changed);
});

test('changing a deleted trip does not bring it back', async () => {
  expect(await updateTrip('gone', (t) => t)).toBeNull();
  expect(await listTrips()).toEqual([]);
});

test('edits made at the same time in two tabs both survive', async () => {
  await putTrip(trip({ receipts: [] }));
  await Promise.all([
    updateTrip('trip', (t) => ({ ...t, receipts: [...t.receipts, dinner()] })),
    updateTrip('trip', (t) => ({ ...t, name: 'Renamed' })),
  ]);
  const t = await getTrip('trip');
  expect(t?.name).toBe('Renamed');
  expect(t?.receipts).toHaveLength(1);
});

test('a failed save is reported and leaves the trip unchanged', async () => {
  const original = trip();
  await putTrip(original);
  const unsaveable = () => ({ ...original, name: (() => 0) as unknown as string });
  await expect(updateTrip('trip', unsaveable)).rejects.toBeInstanceOf(SaveError);
  await expect(putTrip(unsaveable())).rejects.toBeInstanceOf(SaveError);
  expect(await getTrip('trip')).toEqual(original);
});

test('adds a person, but not the same name twice', () => {
  expect(addPerson(trip(), ' Lena ').people.map((p) => p.name)).toEqual(['Ali', 'Sara', 'Omar', 'Lena']);
  expect(() => addPerson(trip(), 'ALI')).toThrow(/two people/i);
});

test('people who are on a receipt cannot be removed', () => {
  const t = trip({ receipts: [dinner({ personIds: ['ali', 'omar'], payerId: 'sara' })] });
  expect(t.people.map((p) => canRemovePerson(t, p.id))).toEqual([false, false, false]);
  const none = trip({ receipts: [] });
  expect(canRemovePerson(none, 'ali')).toBe(true);
});

const photo = (text = 'jpeg') => new Blob([text], { type: 'image/jpeg' });
const textOf = async (b: Blob | null) => b && new TextDecoder().decode(await b.arrayBuffer());

test('a receipt and its photo are saved together', async () => {
  await putTrip(trip({ receipts: [] }));
  expect(await addReceipt('trip', dinner(), photo())).toEqual({ added: true, photoSaved: true });
  expect((await getTrip('trip'))!.receipts).toEqual([dinner()]);
  const saved = await getPhoto('dinner');
  expect(saved!.type).toBe('image/jpeg');
  expect(await textOf(saved)).toBe('jpeg');
});

test('nothing is saved for a deleted trip', async () => {
  expect(await addReceipt('gone', dinner(), photo())).toEqual({ added: false, photoSaved: false });
  expect(await getPhoto('dinner')).toBeNull();
});

test('a receipt is kept even when its photo cannot be saved', async () => {
  await putTrip(trip({ receipts: [] }));
  const bad = { type: 'image/jpeg', arrayBuffer: async () => (() => 0) as unknown as ArrayBuffer } as Blob;
  expect(await addReceipt('trip', dinner(), bad)).toEqual({ added: true, photoSaved: false });
  expect((await getTrip('trip'))!.receipts).toHaveLength(1);
});

test('deleting a receipt or a trip deletes the photos', async () => {
  await putTrip(trip({ receipts: [] }));
  await putTrip(trip({ id: 'other', receipts: [] }));
  await addReceipt('trip', dinner(), photo());
  await addReceipt('trip', lunch(), photo());
  await addReceipt('other', lunch({ id: 'keep' }), photo());
  await deleteReceipt('trip', 'dinner');
  expect((await getTrip('trip'))!.receipts.map((r) => r.id)).toEqual(['lunch']);
  expect(await getPhoto('dinner')).toBeNull();
  expect(await getPhoto('lunch')).not.toBeNull();
  await deleteTrip('trip');
  expect(await getPhoto('lunch')).toBeNull();
  expect(await getPhoto('keep')).not.toBeNull();
});
