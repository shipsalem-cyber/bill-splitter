import { deleteTrip, getTrip, listTrips, putTrip } from '../storage';
import { trip } from '../test-helpers';
import type { ScanResult } from './parse';
import { photoUrl } from './photos';
import { hashFile, scanFiles } from './queue';
import { NoTextError, NotAnImageError, ReaderUnavailableError, type ReceiptReader } from './reader';

const result = (over: Partial<ScanResult> = {}): ScanResult => ({
  items: [{ name: 'Tea', cents: 200, quantity: 1, doubtful: false }], taxCents: 0, serviceCents: 0, discountCents: 0, printedTotalCents: 200, ...over,
});
const file = (name: string, content = name) => new File([content], name, { type: 'image/png' });

/** Answers per file content; checks that files are never read in parallel. */
function fakeReader(answers: Record<string, ScanResult | Error | (() => Promise<ScanResult>)>) {
  let busy = false;
  const order: string[] = [];
  const reader: ReceiptReader = {
    async read(f, onProgress) {
      if (busy) throw new Error('read in parallel');
      busy = true;
      try {
        const key = await f.text();
        order.push(key);
        onProgress(0.5);
        await new Promise((r) => setTimeout(r, 1));
        const a = answers[key] ?? result();
        if (a instanceof Error) throw a;
        return typeof a === 'function' ? await a() : a;
      } finally {
        busy = false;
      }
    },
    close: async () => {},
  };
  return { reader, order };
}
const opts = (reader: ReceiptReader) => ({ reader, onProgress: vi.fn(), onAdded: vi.fn(), confirmDuplicate: vi.fn(async () => false) });

beforeEach(async () => {
  for (const t of await listTrips()) await deleteTrip(t.id);
  await putTrip(trip({ receipts: [] }));
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:photo');
});
afterEach(() => vi.restoreAllMocks());
const receipts = async () => (await getTrip('trip'))!.receipts;

test('each image becomes its own unfinished receipt, in order', async () => {
  const { reader, order } = fakeReader({ b: result({ taxCents: 50, printedTotalCents: 200 }) });
  const o = opts(reader);
  const done = await scanFiles('trip', [file('a'), file('b'), file('c')], o);
  expect(order).toEqual(['a', 'b', 'c']);
  const all = await receipts();
  expect(done).toEqual({ addedIds: all.map((r) => r.id), failed: [] });
  expect(all[0].items[0]).toMatchObject({ name: 'Tea', cents: 200, personIds: [] });
  expect(all[1].taxIncluded).toBe(true);
  expect(o.onProgress).toHaveBeenCalledWith({ index: 1, count: 3, fraction: 0.5 });
  expect(photoUrl(all[0].id)).toBe('blob:photo');
});

test('files that cannot be read are named, and the rest are still added', async () => {
  const { reader } = fakeReader({ b: new NotAnImageError(), c: new NoTextError() });
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((n) => file(n));
  const done = await scanFiles('trip', [a, b, c, d], opts(reader));
  expect(done.addedIds).toHaveLength(2);
  expect(done.failed).toEqual([{ file: b, reason: 'not-image' }, { file: c, reason: 'no-text' }]);
});

test('stops when the reader is unavailable, keeping the files for another try', async () => {
  const { reader, order } = fakeReader({ a: new ReaderUnavailableError() });
  const [a, b] = [file('a'), file('b')];
  const done = await scanFiles('trip', [a, b], opts(reader));
  expect(order).toEqual(['a']);
  expect(done.failed).toEqual([{ file: a, reason: 'unavailable' }, { file: b, reason: 'unavailable' }]);
});

test('asks before adding the same image twice', async () => {
  const { reader } = fakeReader({});
  await scanFiles('trip', [file('a')], opts(reader));
  const no = opts(reader);
  await scanFiles('trip', [file('again', 'a')], no);
  expect(no.confirmDuplicate).toHaveBeenCalledWith('again');
  expect(await receipts()).toHaveLength(1);
  await scanFiles('trip', [file('again', 'a')], { ...opts(reader), confirmDuplicate: async () => true });
  expect(await receipts()).toHaveLength(2);
});

test('a trip deleted during reading stays deleted', async () => {
  const { reader, order } = fakeReader({ a: async () => { await deleteTrip('trip'); return result(); } });
  const done = await scanFiles('trip', [file('a'), file('b')], opts(reader));
  expect(done).toEqual({ addedIds: [], failed: [] });
  expect(order).toEqual(['a']);
  expect(await listTrips()).toEqual([]);
});

test('hashing gives up quietly where the browser does not allow it', async () => {
  expect(await hashFile(file('a'))).toMatch(/^[0-9a-f]{64}$/);
  vi.stubGlobal('crypto', { subtle: undefined });
  expect(await hashFile(file('a'))).toBeNull();
  vi.unstubAllGlobals();
});

test('cancelling stops a reading that never finishes, and keeps what was added', async () => {
  const stop = new AbortController();
  const { reader, order } = fakeReader({ b: () => { setTimeout(() => stop.abort(), 5); return new Promise(() => {}); } });
  const done = await scanFiles('trip', [file('a'), file('b'), file('c')], { ...opts(reader), signal: stop.signal });
  expect(done.addedIds).toHaveLength(1);
  expect(done.failed).toEqual([]);
  expect(order).toEqual(['a', 'b']);
  expect(await receipts()).toHaveLength(1);
});
