import { SaveError, addPerson, canRemovePerson, createTrip, deleteTrip, getTrip, listTrips, putTrip, updateTrip } from './storage';
import { dinner, trip } from './test-helpers';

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
  const t = trip({ receipts: [dinner({ payerId: 'sara' })] });
  expect(t.people.map((p) => canRemovePerson(t, p.id))).toEqual([false, false, false]);
  const none = trip({ receipts: [] });
  expect(canRemovePerson(none, 'ali')).toBe(true);
});
