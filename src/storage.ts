import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { convertReceipt, type OldReceipt } from './legacy';
import type { Person, Receipt, Trip } from './types';

/** Bytes instead of a Blob, because older Safari versions lose stored Blobs. */
interface StoredPhoto { receiptId: string; tripId: string; type: string; bytes: ArrayBuffer }

interface Schema extends DBSchema {
  trips: { key: string; value: Trip };
  photos: { key: string; value: StoredPhoto; indexes: { tripId: string } };
}

/** The browser refused to save, for example because the device is full. */
export class SaveError extends Error {
  constructor(cause: unknown) {
    super('Your last change was not saved. Save a backup and free up space.', { cause });
    this.name = 'SaveError';
  }
}

let opening: Promise<IDBPDatabase<Schema>> | null = null;
function database() {
  opening ??= openDB<Schema>('bill-splitter', 2, {
    async upgrade(db, oldVersion, _, tx) {
      if (oldVersion < 1) db.createObjectStore('trips', { keyPath: 'id' });
      db.createObjectStore('photos', { keyPath: 'receiptId' }).createIndex('tripId', 'tripId');
      // Any failure here cancels the whole upgrade and leaves the old trips as they were.
      for (let c = await tx.objectStore('trips').openCursor(); c; c = await c.continue()) {
        const trip = c.value;
        await c.update({ ...trip, receipts: (trip.receipts as unknown as OldReceipt[]).map((r) => convertReceipt(r, trip.people)) });
      }
    },
    // Another tab has a newer version of the app: step aside so it can open.
    blocking: (_, __, event) => { (event.target as IDBDatabase).close(); opening = null; },
    terminated: () => { opening = null; },
  }).catch((e) => { opening = null; throw e; });
  return opening;
}

export async function listTrips(): Promise<Trip[]> {
  return (await (await database()).getAll('trips')).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getTrip(id: string): Promise<Trip | null> {
  return (await (await database()).get('trips', id)) ?? null;
}

function toPeople(names: string[]): Person[] {
  const clean = names.map((n) => n.trim());
  if (clean.length === 0) throw new Error('Add at least one person');
  if (clean.some((n) => !n)) throw new Error('Every person needs a name');
  if (new Set(clean.map((n) => n.toLocaleLowerCase())).size !== clean.length) throw new Error('Two people have the same name');
  return clean.map((name) => ({ id: crypto.randomUUID(), name }));
}

export async function createTrip(input: { name: string; currency: string; people: string[] }): Promise<Trip> {
  const name = input.name.trim();
  if (!name) throw new Error('Give the trip a name');
  const trip: Trip = { id: crypto.randomUUID(), name, currency: input.currency, people: toPeople(input.people), receipts: [], updatedAt: Date.now() };
  await putTrip(trip);
  return trip;
}

export async function putTrip(trip: Trip): Promise<void> {
  try {
    await (await database()).put('trips', trip);
  } catch (e) {
    throw new SaveError(e);
  }
}

/**
 * Reads and writes in one transaction, so two tabs, or a scan finishing during an edit,
 * cannot erase each other's work. Returns null if the trip has been deleted.
 */
export async function updateTrip(id: string, change: (t: Trip) => Trip): Promise<Trip | null> {
  const tx = (await database()).transaction('trips', 'readwrite');
  const finished = tx.done;
  finished.catch(() => {});
  const stored = await tx.store.get(id);
  if (!stored) return null;
  let next: Trip;
  try {
    next = { ...change(stored), id, updatedAt: Date.now() };
  } catch (e) {
    tx.abort();
    throw e;
  }
  try {
    await tx.store.put(next);
    await finished;
  } catch (e) {
    throw new SaveError(e);
  }
  return next;
}

export async function deleteTrip(id: string): Promise<void> {
  const tx = (await database()).transaction(['trips', 'photos'], 'readwrite');
  const photos = tx.objectStore('photos');
  void tx.objectStore('trips').delete(id);
  for (const key of await photos.index('tripId').getAllKeys(id)) void photos.delete(key);
  await tx.done;
}

/** Saves a receipt with its photo. If the photo does not fit, the receipt is saved without it. */
export async function addReceipt(tripId: string, receipt: Receipt, photo: Blob | null): Promise<{ added: boolean; photoSaved: boolean }> {
  const add = (t: Trip) => ({ ...t, receipts: [...t.receipts, receipt] });
  if (!photo) return { added: Boolean(await updateTrip(tripId, add)), photoSaved: false };
  const bytes = await photo.arrayBuffer();
  const tx = (await database()).transaction(['trips', 'photos'], 'readwrite');
  const finished = tx.done;
  finished.catch(() => {});
  const stored = await tx.objectStore('trips').get(tripId);
  if (!stored) return { added: false, photoSaved: false };
  try {
    await tx.objectStore('photos').put({ receiptId: receipt.id, tripId, type: photo.type, bytes });
    await tx.objectStore('trips').put({ ...add(stored), updatedAt: Date.now() });
    await finished;
    return { added: true, photoSaved: true };
  } catch {
    try { tx.abort(); } catch { /* already over */ }
    return { added: Boolean(await updateTrip(tripId, add)), photoSaved: false };
  }
}

export async function deleteReceipt(tripId: string, receiptId: string): Promise<void> {
  await updateTrip(tripId, (t) => ({ ...t, receipts: t.receipts.filter((r) => r.id !== receiptId) }));
  await (await database()).delete('photos', receiptId);
}

export async function getPhoto(receiptId: string): Promise<Blob | null> {
  const p = await (await database()).get('photos', receiptId);
  return p ? new Blob([p.bytes], { type: p.type }) : null;
}

/** Puts a restored trip in place of any trip with the same id. Photos the backup lacks are kept if their receipt still exists. */
export async function replaceTrip(trip: Trip, photos: Record<string, Blob>): Promise<void> {
  const incoming = await Promise.all(Object.entries(photos).map(async ([receiptId, b]): Promise<StoredPhoto> => ({ receiptId, tripId: trip.id, type: b.type, bytes: await b.arrayBuffer() })));
  const tx = (await database()).transaction(['trips', 'photos'], 'readwrite');
  const finished = tx.done;
  finished.catch(() => {});
  try {
    const store = tx.objectStore('photos');
    for (const key of await store.index('tripId').getAllKeys(trip.id)) if (!trip.receipts.some((r) => r.id === key)) await store.delete(key);
    for (const p of incoming) await store.put(p);
    await tx.objectStore('trips').put(trip);
    await finished;
  } catch (e) {
    try { tx.abort(); } catch { /* already over */ }
    throw new SaveError(e);
  }
}

export function addPerson(trip: Trip, name: string): Trip {
  const [added] = toPeople([...trip.people.map((p) => p.name), name]).slice(-1);
  return { ...trip, people: [...trip.people, added] };
}

export function canRemovePerson(trip: Trip, personId: string): boolean {
  return !trip.receipts.some((r) => r.payerId === personId || r.personIds.includes(personId));
}

/** Asks the browser not to clear our data by itself. */
export async function askToKeepData(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
