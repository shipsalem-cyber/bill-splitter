import { CURRENCIES } from './currencies';
import { convertReceipt, type OldReceipt } from './legacy';
import { replaceTrip } from './storage';
import type { Person, Receipt, Trip } from './types';

export interface Backup { trip: Trip; photos: Record<string, Blob> }

export class BackupError extends Error {
  constructor() {
    super("This backup can't be read. Your trips are unchanged.");
    this.name = 'BackupError';
  }
}

async function toBase64(photo: Blob): Promise<string> {
  const bytes = new Uint8Array(await photo.arrayBuffer());
  let text = '';
  // In pieces, because a whole photo is too long for one call.
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

/** Version 2 holds photos as base64 JPEG by receipt id. Version 1 listed items and had no photos. */
export async function makeBackup(trip: Trip, photos: Record<string, Blob> = {}): Promise<{ filename: string; text: string }> {
  const safe = trip.name.replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').replace(/\s+/g, ' ').trim() || 'Trip';
  const encoded: Record<string, string> = {};
  for (const [id, photo] of Object.entries(photos)) encoded[id] = await toBase64(photo);
  return { filename: `${safe} backup.json`, text: JSON.stringify({ app: 'bill-splitter', version: 2, trip, photos: encoded }) };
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
export function readBackup(text: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return fail();
  }
  const file = object(data);
  if (file.app !== 'bill-splitter' || (file.version !== 1 && file.version !== 2)) fail();
  const t = object(file.trip);

  const people = unique(list(t.people).map((v): Person => {
    const p = object(v);
    return { id: string(p.id), name: string(p.name) };
  }));
  const ids = new Set(people.map((p) => p.id));
  const person = (v: unknown) => (ids.has(string(v)) ? string(v) : fail());

  const persons = (v: unknown): string[] => {
    const all = list(v).map(person);
    return new Set(all).size === all.length ? all : fail();
  };
  const common = (r: Fields) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(string(r.date))) fail();
    return { id: string(r.id), name: string(r.name), date: string(r.date), payerId: orNull(person)(r.payerId), imageHash: orNull(string)(r.imageHash) };
  };
  const receipt = (v: unknown): Receipt => {
    const r = object(v);
    const personIds = persons(r.personIds);
    const fixed = Object.fromEntries(Object.entries(object(r.fixed)).map(([id, c]) => [personIds.includes(id) ? id : fail(), count(c)]));
    return { ...common(r), totalCents: orNull(count)(r.totalCents), unsure: bool(r.unsure), personIds, fixed };
  };
  const tip = (v: unknown): OldReceipt['tip'] => {
    const x = object(v);
    if (x.kind === 'none') return { kind: 'none' };
    if (x.kind === 'amount') return { kind: 'amount', cents: count(x.cents) };
    if (x.kind === 'percent' && typeof x.percent === 'number' && x.percent >= 0 && x.percent <= 100) return { kind: 'percent', percent: x.percent };
    return fail();
  };
  const oldReceipt = (v: unknown): Receipt => {
    const r = object(v);
    return convertReceipt({
      ...common(r), tip: tip(r.tip),
      items: list(r.items).map((i) => ({ cents: orNull(count)(object(i).cents), personIds: persons(object(i).personIds) })),
      taxCents: count(r.taxCents), taxIncluded: bool(r.taxIncluded), serviceCents: count(r.serviceCents), discountCents: count(r.discountCents),
      printedTotalCents: orNull(count)(r.printedTotalCents), mismatchAccepted: bool(r.mismatchAccepted),
    }, people);
  };
  const receipts = unique(list(t.receipts).map(file.version === 1 ? oldReceipt : receipt));
  const currency = string(t.currency);
  if (!CURRENCIES.includes(currency) || people.length === 0) fail();
  const photos: Record<string, Blob> = {};
  if (file.version === 2) {
    for (const [id, encoded] of Object.entries(object(file.photos))) {
      if (!receipts.some((r) => r.id === id)) fail();
      photos[id] = fromBase64(string(encoded));
    }
  }
  return { trip: { id: string(t.id), name: string(t.name), currency, people, receipts, updatedAt: count(t.updatedAt) }, photos };
}

function fromBase64(text: string): Blob {
  try {
    return new Blob([Uint8Array.from(atob(text), (c) => c.charCodeAt(0))], { type: 'image/jpeg' });
  } catch {
    return fail();
  }
}

export async function restoreBackup({ trip, photos }: Backup, mode: 'replace' | 'copy'): Promise<Trip> {
  if (mode === 'replace') {
    const restored = { ...trip, updatedAt: Date.now() };
    await replaceTrip(restored, photos);
    return restored;
  }
  // Photos are found by receipt id, so a copy needs ids of its own.
  const ids = new Map(trip.receipts.map((r) => [r.id, crypto.randomUUID() as string]));
  const copy: Trip = {
    ...trip, id: crypto.randomUUID(), name: `${trip.name} (copy)`, updatedAt: Date.now(),
    receipts: trip.receipts.map((r) => ({ ...r, id: ids.get(r.id)! })),
  };
  await replaceTrip(copy, Object.fromEntries(Object.entries(photos).map(([id, p]) => [ids.get(id)!, p])));
  return copy;
}
