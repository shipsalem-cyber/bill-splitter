import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Person, Trip } from './types';

interface Schema extends DBSchema { trips: { key: string; value: Trip } }

/** The browser refused to save, for example because the device is full. */
export class SaveError extends Error {
  constructor(cause: unknown) {
    super('Your last change was not saved. Save a backup and free up space.', { cause });
    this.name = 'SaveError';
  }
}

let opening: Promise<IDBPDatabase<Schema>> | null = null;
function database() {
  opening ??= openDB<Schema>('bill-splitter', 1, {
    upgrade: (db) => { db.createObjectStore('trips', { keyPath: 'id' }); },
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
  await (await database()).delete('trips', id);
}

export function addPerson(trip: Trip, name: string): Trip {
  const [added] = toPeople([...trip.people.map((p) => p.name), name]).slice(-1);
  return { ...trip, people: [...trip.people, added] };
}

export function canRemovePerson(trip: Trip, personId: string): boolean {
  return !trip.receipts.some((r) => r.payerId === personId || r.items.some((i) => i.personIds.includes(personId)));
}

/** Asks the browser not to clear our data by itself. */
export async function askToKeepData(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
