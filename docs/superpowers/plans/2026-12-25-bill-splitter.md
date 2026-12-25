# Bill Splitter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A private web app that groups receipts into trips, reads them on the device, and works out who pays whom.

**Architecture:** A static site with no server. Pure math and text-parsing modules sit under a small IndexedDB layer and React screens. Scanning is behind one interface (`ReceiptReader`), so AI could replace it later.

**Tech Stack:** TypeScript, React 19, Vite 8, Vitest 5 with jsdom and Testing Library, idb 8, Tesseract.js 7, vite-plugin-pwa 2, Playwright 1.66.

**Spec:** `bill-splitter-design.md`

## Global Constraints

- Money is whole cents (integers) everywhere. Only `src/money.ts` converts to or from text.
- The running app makes no request to any other origin. No analytics.
- Receipt photos are never written to storage; originals are never changed.
- One currency per trip, two decimal places. English receipts.
- Images: JPEG, PNG, WebP, and HEIC where the browser can open it. No PDF.
- Browsers: current Safari on iPhone, Chrome on Android, current desktop browsers.
- Button text, verbatim: **New trip**, **Take photo**, **Choose from device**, **Type it in**, **Settle up**, **Everyone**, **Share**, **Copy**, **Save backup**.
- The app lives at the working-directory root. Task 1 runs `git init`; every task ends with a commit.

## Review Focus

1. A discount larger than the items: the receipt stays unfinished; nobody gets a negative share. (Task 2)
2. The same trip open in two tabs: an edit in one must not erase a receipt added in the other. (Task 4)
3. A trip deleted while its photos are still being read: it must not come back. (Task 10)
4. "TOTAL INCL. VAT 40.00": read as the total, not as tax. (Task 8)
5. A negative line such as "Promo -2.00": read as a discount, not as an item. (Task 8)

## File Structure

| File | Responsibility |
|---|---|
| `src/types.ts` | Shared data types |
| `src/money.ts` | Parse, format and allocate cents |
| `src/receipt.ts` | Receipt totals, shares, finished check |
| `src/settle.ts` | Trip balances and payments |
| `src/storage.ts`, `src/backup.ts` | IndexedDB; backup files |
| `src/scan/parse.ts`, `image.ts`, `reader.ts`, `queue.ts` | Text to lines; photo preparation; Tesseract; batch reading |
| `src/screens/*.tsx` | One file per screen |
| `src/App.tsx`, `src/route.ts` | Shell and hash routing |
| `scripts/copy-ocr.mjs` | Copies reader files into `public/ocr/` |
| `e2e/app.spec.ts` | Real-browser checks |

Unit tests sit beside each file as `*.test.ts(x)`.

---

### Task 1: Project setup and money

**Files:** Create project config, `src/types.ts`, `src/money.ts`; Test `src/money.test.ts`

**Interfaces - Produces:**

```ts
// types.ts
type Cents = number;
interface Person { id: string; name: string }
interface Item { id: string; name: string; cents: Cents | null; quantity: number; personIds: string[]; doubtful: boolean }
type Tip = { kind: 'none' } | { kind: 'percent'; percent: number } | { kind: 'amount'; cents: Cents };
interface Receipt {
  id: string; name: string; date: string /* YYYY-MM-DD */; items: Item[];
  taxCents: Cents; taxIncluded: boolean; serviceCents: Cents; discountCents: Cents; // all >= 0
  printedTotalCents: Cents | null; mismatchAccepted: boolean;
  tip: Tip; payerId: string | null; imageHash: string | null;
}
interface Trip { id: string; name: string; currency: string; people: Person[]; receipts: Receipt[]; updatedAt: number }

// money.ts
parseMoney(text: string): Cents | null
formatMoney(cents: Cents, currency?: string): string  // no currency: "11.25"
allocate(amount: Cents, weights: number[]): Cents[]   // largest remainder; ties go to the earlier index
```

- [ ] **Step 1:** Scaffold with Vite's React + TypeScript template (strict mode), add Vitest and jsdom, scripts `dev`, `build`, `test`, `typecheck`, and a `.gitignore` covering `node_modules`, `dist`, `public/ocr`. Run `git init`.
- [ ] **Step 2: Write failing tests**

```ts
test.each([['3.50',350],['3,50',350],['$1,234.50',123450],['1.234,50',123450],['7',700],['-2.00',-200],
  ['3.5O',null],['',null],['3.505',null]])('parseMoney %s', (t,c) => expect(parseMoney(t)).toBe(c));
test('format', () => expect(formatMoney(1125)).toBe('11.25'));
test('allocate', () => {
  expect(allocate(800,[900,900,1400])).toEqual([225,225,350]);
  expect(allocate(100,[1,1,1])).toEqual([34,33,33]);
  expect(allocate(-100,[1,1,1])).toEqual([-34,-33,-33]);
  expect(() => allocate(100,[0,0])).toThrow();
});
```

- [ ] **Step 3:** Run `npm test`. Expected: FAIL, functions missing.
- [ ] **Step 4:** Implement the three functions.
- [ ] **Step 5:** Run `npm test && npm run typecheck && npm run build`. Expected: all pass.
- [ ] **Step 6:** Commit `set up project and money math`.

### Task 2: Receipt math

**Files:** Create `src/receipt.ts`; Test `src/receipt.test.ts`

**Interfaces - Consumes:** Task 1. **Produces:**

```ts
newReceipt(date: string): Receipt            // empty, tip none, payer null
itemsTotal(r: Receipt): Cents                // null prices count as 0
receiptTotal(r: Receipt): Cents              // items + added tax + service + tip - discount
receiptDifference(r: Receipt): Cents | null  // printed total - (items + added tax + service - discount); null if no printed total
inferTaxIncluded(r: Receipt): boolean        // tax > 0 and items + service - discount === printed total
separateItem(item: Item): Item[]
type Problem = 'no-items' | 'missing-price' | 'unassigned' | 'no-payer' | 'mismatch' | 'discount-too-large';
receiptProblems(r: Receipt): Problem[]       // [] means finished
splitReceipt(r: Receipt, people: Person[]): Record<string, Cents> // throws if unfinished or shares do not equal the total
```

Rules: a percent tip is `Math.round(itemsTotal * percent / 100)`. An item's leftover cents start at sharer `itemIndex % sharers.length`, with sharers in trip order. Tax + service + tip - discount is allocated once, as one net amount, weighted by each person's item subtotal. `no-items` also covers an item total of zero. `discount-too-large` means the discount exceeds the item total.

- [ ] **Step 1: Write failing tests**, using small builder helpers:
  - `spec example`: pizza 1800 (Ali, Sara), burger 1400 (Omar), tax 300, tip amount 500 -> `{ali:1125, sara:1125, omar:1750}`.
  - `leftover cents rotate`: two 100-cent items, each shared by three -> `{a:67, b:67, c:66}`.
  - `included tax`: items 4000, tax 500, printed 4000 -> `inferTaxIncluded` is `true`; with `taxIncluded` set, `receiptTotal` is 4000.
  - `difference`: items 3200, tax 300, printed 3850 -> 350; problems include `mismatch` until `mismatchAccepted` is true.
  - `separate`: `"2 Burger"`, quantity 2, 2801 -> two items named `"Burger"`, 1401 and 1400, quantity 1, different ids, same `personIds`.
  - `discount-too-large`: items 500, discount 600 -> reported, and `splitReceipt` throws.
  - `random receipts`: 5,000 seeded random receipts; shares always sum to `receiptTotal` and none is negative.
- [ ] **Step 2:** Run `npm test -- receipt`. Expected: FAIL.
- [ ] **Step 3:** Implement `src/receipt.ts`.
- [ ] **Step 4:** Run again. Expected: PASS.
- [ ] **Step 5:** Commit `add receipt splitting`.

### Task 3: Trip settle-up

**Files:** Create `src/settle.ts`; Test `src/settle.test.ts`

**Interfaces - Consumes:** `splitReceipt`, `receiptProblems`, `receiptTotal`. **Produces:**

```ts
interface Balance { personId: string; paid: Cents; share: Cents; balance: Cents; byReceipt: { receiptId: string; share: Cents }[] }
interface Payment { from: string; to: string; cents: Cents }
interface Settlement { total: Cents; balances: Balance[]; payments: Payment[]; unfinishedIds: string[] }
settleTrip(trip: Trip): Settlement           // finished receipts only
settlementMessage(trip: Trip, s: Settlement): string
```

Payments: match the largest debtor with the largest creditor and repeat; ties go to trip order.

- [ ] **Step 1: Write failing tests**
  - `spec trip`: 40.00 dinner paid by Omar and 30.00 lunch paid by Ali -> balances Ali 875, Sara -2125, Omar 1250; payments Sara to Omar 1250, then Sara to Ali 875.
  - `message` is exactly `"Beach weekend: 70.00\nSara pays Omar 12.50\nSara pays Ali 8.75"`. When nothing is owed, the second line is `"Everyone is settled up"`. With one unfinished receipt it ends `"\n1 unfinished receipt not included"` (plural `receipts`).
  - `unfinished receipts` are excluded from the totals and listed.
  - `random trips`: 2,000 seeded trips; balances sum to zero, applying the payments clears every balance, and there are at most `people - 1` payments.
- [ ] **Step 2:** Run `npm test -- settle`. Expected: FAIL.
- [ ] **Step 3:** Implement. **Step 4:** Run again. Expected: PASS.
- [ ] **Step 5:** Commit `add trip settle-up`.

### Task 4: Saving trips and backups

**Files:** Create `src/storage.ts`, `src/backup.ts`; Test both, using `fake-indexeddb`

**Interfaces - Produces:**

```ts
// storage.ts: database "bill-splitter", version 1, store "trips" keyed by id
listTrips(): Promise<Trip[]>                 // newest updatedAt first
getTrip(id: string): Promise<Trip | null>
createTrip(input: { name: string; currency: string; people: string[] }): Promise<Trip>
updateTrip(id: string, change: (t: Trip) => Trip): Promise<Trip | null> // read and write in one transaction; null if deleted
putTrip(t: Trip): Promise<void>
deleteTrip(id: string): Promise<void>
canRemovePerson(t: Trip, personId: string): boolean // false if on any item or a payer
class SaveError extends Error {}             // wraps every failed write, including a full device
askToKeepData(): Promise<boolean>            // navigator.storage.persist, false if unsupported

// backup.ts: JSON { app: "bill-splitter", version: 1, trip }
makeBackup(t: Trip): { filename: string; text: string }
readBackup(text: string): Trip               // throws BackupError
restoreBackup(t: Trip, mode: 'replace' | 'copy'): Promise<Trip> // copy: new trip id, name + " (copy)"
```

Names are trimmed; empty names and duplicates (ignoring case) are rejected with an `Error`. Screens always change trips through `updateTrip`, never by writing back a whole trip they loaded earlier.

- [ ] **Step 1: Write failing tests**
  - Create, update, list, delete; `updateTrip` after a delete returns `null` and creates nothing.
  - `two tabs`: two concurrent `updateTrip` calls, one adding a receipt and one renaming the trip, both survive.
  - A failed write rejects with `SaveError`, and the stored trip is unchanged.
  - Backup round trip is deeply equal.
  - `readBackup` rejects: non-JSON, wrong `app`, version 2, a fractional `cents`, and an item naming an unknown person.
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `save trips on the device`.

### Task 5: Trips list and trip screen

**Files:** Create `src/App.tsx`, `src/route.ts`, `src/useTrip.ts`, `src/styles.css`, `src/screens/{TripList,NewTrip,TripPage}.tsx`; Test `src/screens/trips.test.tsx`

**Interfaces - Produces:** hash routes `#/`, `#/new`, `#/trip/:id`, `#/trip/:id/receipt/:rid`, `#/trip/:id/settle`; `useTrip(id): { trip: Trip | null | undefined; change(fn: (t: Trip) => Trip): Promise<void>; error: string | null }`, where `undefined` means loading. It reloads when the tab becomes visible.

Currencies offered: USD, EUR, GBP, AED, SAR, AUD, CAD, CHF, INR, MYR, SGD, THB, TRY, PLN, SEK, NOK, DKK, BRL, MXN, ZAR. Default USD. A `SaveError` shows: `"Your last change was not saved. Save a backup and free up space."`

Layout: phone first, readable at 320 px wide, touch targets at least 44 px, light and dark, real labels on every field.

- [ ] **Step 1: Write failing tests**
  - Creating "Beach weekend" with Ali, Sara and Omar opens its page.
  - The trip page lists receipts with date, payer and total, marks unfinished ones, and shows a trip total of finished receipts only.
  - A person who is on a receipt cannot be removed, and the page says why.
  - Deleting a trip or a receipt asks for confirmation.
  - An unknown trip id shows "Trip not found" with a link home.
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Open `npm run dev` at 375 px and 1280 px wide; check there is no sideways scrolling. Commit `add trip screens`.

### Task 6: Receipt editor

**Files:** Create `src/screens/ReceiptPage.tsx`, `src/screens/receipt/{CheckItems,WhoHadWhat,TipAndPayer}.tsx`; Test `src/screens/receipt.test.tsx`

**Interfaces - Consumes:** Tasks 2, 4, 5. **Produces:** `CheckItems` accepts an optional `photoUrl: string` and `onConfirmed(): void`, used in Task 10.

Three steps in order: items, people, tip and payer. **Type it in** creates a `newReceipt` and opens step one. Every edit saves immediately. Editing a line clears its `doubtful` mark. Changing an amount clears `mismatchAccepted`. `taxIncluded` is inferred until the user switches it by hand.

- [ ] **Step 1: Write failing tests**
  - Entering the spec's 40.00 dinner by hand and choosing Omar as payer returns to the trip page showing `Omar paid 40.00`.
  - Text such as `3.5O` in a price shows "Enter a price like 3.50" and is not saved as a number.
  - Items 3.50 short show `Items are 3.50 short of the total`, and continuing needs a confirmation. The opposite case reads `Items are 3.50 over the total`.
  - **Everyone** selects all the trip's people; an item with no name blocks the next step.
  - A quantity-2 line can be separated.
  - Leaving halfway and reopening keeps everything entered.
  - A discount larger than the items shows "The discount is more than the items" and blocks finishing.
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `add receipt editor`.

### Task 7: Settle up, sharing and backups

**Files:** Create `src/share.ts`, `src/screens/SettlePage.tsx`, `src/screens/BackupControls.tsx`; Test `src/screens/settle.test.tsx`

**Interfaces - Produces:** `shareText(text: string): Promise<'shared' | 'copied' | 'cancelled' | 'failed'>`: uses `navigator.share`, else the clipboard; a dismissed share menu is `cancelled`, not an error.

- [ ] **Step 1: Write failing tests**
  - The spec trip shows both payments, and expanding Sara shows paid 0.00 and shares 11.25 and 10.00.
  - An unfinished receipt produces a visible notice naming it.
  - **Share** falls back to copying; on `failed`, the message appears as selectable text.
  - **Save backup** downloads the file; a damaged file shows "This backup can't be read. Your trips are unchanged."
  - Restoring a trip already present offers **Replace** and **Keep both**.
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `add settle up and backups`. The app is now usable with typed receipts.

### Task 8: Turning text into receipt lines

**Files:** Create `src/scan/parse.ts`; Test `src/scan/parse.test.ts`

**Interfaces - Produces:**

```ts
interface OcrLine { text: string; confidence: number }  // confidence 0-100
interface ScanResult {
  items: { name: string; cents: Cents | null; quantity: number; doubtful: boolean }[];
  taxCents: Cents; serviceCents: Cents; discountCents: Cents; printedTotalCents: Cents | null;
}
parseReceiptLines(lines: OcrLine[]): ScanResult
```

Only lines ending in something price-like are used. An unclear price such as `3.5O` gives `cents: null, doubtful: true`; characters are never silently corrected. Confidence below 70 also sets `doubtful`. Match each line in this order, ignoring case:

1. subtotal, cash, change, card, visa, mastercard: ignore
2. total with incl/including: total
3. tax, vat, gst: tax (several are added together)
4. service, gratuity, tip: service
5. discount, promo, coupon, or a negative price: discount, stored as positive
6. total, amount due, balance due: total (the last one wins)
7. anything else: item, with a leading `2 ` or `2x ` read as the quantity and the name kept as printed

- [ ] **Step 1: Write failing tests**
  - `Pizza 18.00`, `2 Burger 28.00`, `C0ke 3.5O`, `Subtotal 46.00`, `Tax 3.00`, `TOTAL 52.50` -> three items, burger quantity 2, Coke null and doubtful, tax 300, total 5250.
  - `TOTAL INCL. VAT 40.00` -> total 4000, tax 0. `TOTAL TAX 3.00` -> tax 300.
  - `Promo -2.00` and `Loyalty 2.00-` -> discount 400 in total, no items.
  - `Soup 4,50` -> 450. `Tel 555 0199` and `25/12/2026` -> ignored.
  - Confidence 40 on `Tea 2.00` -> 200 and doubtful.
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `parse receipt text`.

### Task 9: Reading a photo on the device

**Files:** Create `src/scan/image.ts`, `src/scan/reader.ts`, `scripts/copy-ocr.mjs`; Test `src/scan/image.test.ts`, `e2e/app.spec.ts`

**Interfaces - Produces:**

```ts
stretchContrast(pixels: Uint8ClampedArray): void     // RGBA in place: gray, then 1st-99th percentile to 0-255
prepareImage(file: Blob): Promise<HTMLCanvasElement> // applies photo rotation; longest side at most 3000 px
interface ReceiptReader { read(file: Blob, onProgress: (fraction: number) => void): Promise<ScanResult>; close(): Promise<void> }
createDeviceReader(): ReceiptReader
class NotAnImageError extends Error {}  class NoTextError extends Error {}  class ReaderUnavailableError extends Error {}
```

`copy-ocr.mjs` runs before `dev` and `build`. It copies the Tesseract.js worker, every `tesseract-core*` file, and `eng.traineddata.gz` from the `@tesseract.js-data/eng` package into `public/ocr/`. Set `workerPath`, `corePath` and `langPath` to those copies. Request line output with `recognize(canvas, {}, { blocks: true })`. Create the worker on the first scan and reuse it.

- [ ] **Step 1:** Write failing tests: `stretchContrast` maps a 100-150 gray ramp to 0-255 and leaves a single-color image without NaN or a crash.
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement both files and the script. **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Add a Playwright test that renders a clean receipt to PNG in the page and reads it with the real reader. Expect Pizza 1800, Burger 1400, total 3500, and **no request to another origin**. Use installed Chrome (`channel: 'chrome'`); ask before downloading a browser.
- [ ] **Step 6:** Run `npx playwright test`. Expected: PASS. Commit `read receipts on the device`.

### Task 10: Camera and device images

**Files:** Create `src/scan/queue.ts`, `src/scan/photos.ts`, `src/screens/AddReceipt.tsx`; Modify `TripPage.tsx`, `ReceiptPage.tsx`; Test `src/scan/queue.test.ts`, `src/screens/add.test.tsx`

**Interfaces - Produces:**

```ts
hashFile(file: Blob): Promise<string | null>  // SHA-256; null where the browser does not allow it
scanFiles(tripId: string, files: File[], opts: {
  reader: ReceiptReader;
  onProgress(p: { index: number; count: number; fraction: number }): void;
  confirmDuplicate(name: string): Promise<boolean>;
}): Promise<{ addedIds: string[]; failed: { name: string; reason: 'not-image' | 'no-text' | 'unavailable' }[] }>
// photos.ts, memory only
keepPhoto(receiptId: string, file: Blob): void; photoUrl(receiptId: string): string | null; dropPhoto(receiptId: string): void
```

**Take photo** is a file input with `capture="environment"`; **Choose from device** is a separate one with `multiple`. Both use `accept="image/*"`. Files are read one at a time, and each receipt is saved as soon as it is read. One added receipt opens directly; several stay on the trip page. Confirming the items calls `dropPhoto`.

- [ ] **Step 1: Write failing tests** with a fake reader
  - Three files become three unfinished receipts in order, never read in parallel.
  - A bad second file is reported by name, and files one and three are still added.
  - A repeated image asks first; answering no skips it.
  - Deleting the trip during reading adds nothing, and the trip stays deleted.
  - `no-text` shows "No text found. Try a flatter, brighter photo." with **Take photo** and **Type it in**; `unavailable` offers **Try again** and **Type it in**.
  - The photo shows beside the items, can be zoomed, and is gone after confirmation.
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `add receipts from camera and device`.

### Task 11: Offline use and keeping data safe

**Files:** Modify `vite.config.ts`, `src/App.tsx`; Create `src/screens/InstallHint.tsx`, app icons; Test `src/screens/install.test.tsx`, `e2e/app.spec.ts`

Precache the app itself. Cache `/ocr/` files on first use, not at first visit. Do not reload automatically for an update while a receipt is open. `InstallHint` appears before the first trip is created, unless the app already runs from the Home Screen: iPhone gets written steps, Chrome gets its install prompt. It can be skipped. `askToKeepData` runs after the first trip is created.

- [ ] **Step 1:** Write failing tests: the hint shows before the first trip, not in installed mode, and skipping still lets a trip be created.
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Add Playwright tests against `vite preview`: scan once, go offline, reload, then scan again successfully; and a trip survives closing and reopening the page.
- [ ] **Step 6:** Run `npm test && npm run typecheck && npm run build && npx playwright test`. Expected: all pass. Commit `work offline`.

### Task 12: Real receipts and publishing

**Files:** Create `scripts/measure.md` (results only), `README.md`; Modify `src/scan/{parse,image}.ts` as the results require

**Needs the user:** 10-20 receipt photos with card details covered, a choice of host, and sign-in to it. Keep the photos in a git-ignored `samples/` folder.

- [ ] **Step 1:** For each photo, count item lines whose name is recognizable and whose price is exact, divided by all item lines. Record one row per photo and the overall percentage.
- [ ] **Step 2:** Tune, adding a parser test for each pattern fixed. Keep a third of the photos untouched until the end, and report their score separately.
- [ ] **Step 3:** Apply the spec's rule: 80% or more, continue; below 60%, stop and reconsider AI scanning; in between, ask the user.
- [ ] **Step 4:** Write the README: running, testing, building, and where data is stored.
- [ ] **Step 5:** Ask before publishing. Then deploy `dist/` over HTTPS and check on a real iPhone and Android phone: camera, device images, sharing, Home Screen and offline. Time one typical receipt; the target is under two minutes.
- [ ] **Step 6:** Commit `tune scanning and document the app`.
