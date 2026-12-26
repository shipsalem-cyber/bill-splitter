import { expect, test } from '@playwright/test';

const APP = 'http://localhost:5198/bill-splitter/';

test('a trip saved by the first version opens with the same amounts', async ({ page }) => {
  await page.goto(`${APP}icon.svg`);
  await page.evaluate(() => new Promise<void>((done, fail) => {
    const open = indexedDB.open('bill-splitter', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('trips', { keyPath: 'id' });
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('trips', 'readwrite');
      const item = (name: string, cents: number, personIds: string[]) => ({ id: name, name, cents, quantity: 1, personIds, doubtful: false });
      tx.objectStore('trips').put({
        id: 't', name: 'Old trip', currency: 'USD', updatedAt: 1, people: [{ id: 'a', name: 'Ali' }, { id: 's', name: 'Sara' }, { id: 'o', name: 'Omar' }],
        receipts: [{
          id: 'r', scanned: false, name: 'Dinner', date: '2026-12-24', items: [item('Pizza', 1800, ['a', 's']), item('Burger', 1400, ['o'])],
          taxCents: 300, taxIncluded: false, taxIncludedByHand: false, serviceCents: 0, discountCents: 0, printedTotalCents: null,
          mismatchAccepted: false, tip: { kind: 'amount', cents: 500 }, payerId: 'o', imageHash: null,
        }],
      });
      tx.oncomplete = () => { open.result.close(); done(); };
    };
  }));
  await page.goto(`${APP}#/trip/t/settle`);
  await expect(page.getByRole('list', { name: 'Payments' })).toContainText('Ali pays Omar11.25');
  await expect(page.getByRole('list', { name: 'Payments' })).toContainText('Sara pays Omar11.25');
});
