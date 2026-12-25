import { CURRENCIES } from './currencies';
import { putTrip } from './storage';
import type { Item, Person, Receipt, Tip, Trip } from './types';

export class BackupError extends Error {
  constructor() {
    super("This backup can't be read. Your trips are unchanged.");
    this.name = 'BackupError';
  }
}

export function makeBackup(trip: Trip): { filename: string; text: string } {
  const safe = trip.name.replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').replace(/\s+/g, ' ').trim() || 'Trip';
  return { filename: `${safe} backup.json`, text: JSON.stringify({ app: 'bill-splitter', version: 1, trip }, null, 2) };
}

type Fields = Record<string, unknown>;
const fail = (): never => { throw new BackupError(); };
const object = (v: unknown): Fields => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Fields) : fail());
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : fail());
const string = (v: unknown): string => (typeof v === 'string' ? v : fail());
const bool = (v: unknown): boolean => (typeof v === 'boolean' ? v : fail());
const count = (v: unknown): number => (Number.isSafeInteger(v) && (v as number) >= 0 ? (v as number) : fail());
const orNull = <T>(read: (v: unknown) => T) => (v: unknown): T | null => (v === null ? null : read(v));
const unique = <T extends { id: string }>(all: T[]): T[] => (new Set(all.map((x) => x.id)).size === all.length ? all : fail());

/** Checks every field, because a damaged file must never reach the saved trips. */
export function readBackup(text: string): Trip {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return fail();
  }
  const file = object(data);
  if (file.app !== 'bill-splitter' || file.version !== 1) fail();
  const t = object(file.trip);

  const people = unique(list(t.people).map((v): Person => {
    const p = object(v);
    return { id: string(p.id), name: string(p.name) };
  }));
  const ids = new Set(people.map((p) => p.id));
  const person = (v: unknown) => (ids.has(string(v)) ? string(v) : fail());

  const item = (v: unknown): Item => {
    const i = object(v);
    const personIds = list(i.personIds).map(person);
    if (new Set(personIds).size !== personIds.length) fail();
    const quantity = count(i.quantity);
    if (quantity < 1 || quantity > 99) fail();
    return { id: string(i.id), name: string(i.name), cents: orNull(count)(i.cents), quantity, personIds, doubtful: bool(i.doubtful) };
  };
  const tip = (v: unknown): Tip => {
    const x = object(v);
    if (x.kind === 'none') return { kind: 'none' };
    if (x.kind === 'amount') return { kind: 'amount', cents: count(x.cents) };
    if (x.kind === 'percent' && typeof x.percent === 'number' && x.percent >= 0 && x.percent <= 100) return { kind: 'percent', percent: x.percent };
    return fail();
  };
  const receipts = unique(list(t.receipts).map((v): Receipt => {
    const r = object(v);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(string(r.date))) fail();
    return {
      id: string(r.id), scanned: bool(r.scanned), name: string(r.name), date: string(r.date), items: unique(list(r.items).map(item)),
      taxCents: count(r.taxCents), taxIncluded: bool(r.taxIncluded), taxIncludedByHand: bool(r.taxIncludedByHand), serviceCents: count(r.serviceCents), discountCents: count(r.discountCents),
      printedTotalCents: orNull(count)(r.printedTotalCents), mismatchAccepted: bool(r.mismatchAccepted), tip: tip(r.tip),
      payerId: orNull(person)(r.payerId), imageHash: orNull(string)(r.imageHash),
    };
  }));
  const currency = string(t.currency);
  if (!CURRENCIES.includes(currency) || people.length === 0) fail();
  return { id: string(t.id), name: string(t.name), currency, people, receipts, updatedAt: count(t.updatedAt) };
}

export async function restoreBackup(trip: Trip, mode: 'replace' | 'copy'): Promise<Trip> {
  const restored: Trip = {
    ...trip, updatedAt: Date.now(),
    ...(mode === 'copy' && { id: crypto.randomUUID(), name: `${trip.name} (copy)` }),
  };
  await putTrip(restored);
  return restored;
}
