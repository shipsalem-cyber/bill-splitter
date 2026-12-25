import { expect, test } from '@playwright/test';
import { DINNER, receiptImage } from './receipt-image';

const DEV = 'http://localhost:5199';

async function read(page: import('@playwright/test').Page, image: Buffer) {
  return page.evaluate(async (base64) => {
    const path = '/src/scan/reader.ts';
    const { createDeviceReader } = await import(/* @vite-ignore */ path);
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const reader = createDeviceReader();
    try {
      return { result: await reader.read(new Blob([bytes]), () => {}) };
    } catch (e) {
      return { error: (e as Error).constructor.name };
    } finally {
      await reader.close();
    }
  }, image.toString('base64'));
}

test('reads a receipt without contacting any other site', async ({ page }) => {
  const elsewhere: string[] = [];
  page.context().on('request', (r) => { if (!r.url().startsWith(DEV) && !/^(blob|data):/.test(r.url())) elsewhere.push(r.url()); });
  await page.goto(DEV);
  const { result } = await read(page, await receiptImage(page, DINNER));
  expect(result.items.map((i: { name: string; cents: number }) => [i.name, i.cents])).toEqual([['Pizza', 1800], ['Burger', 1400]]);
  expect(result.taxCents).toBe(300);
  expect(result.printedTotalCents).toBe(3500);
  expect(elsewhere).toEqual([]);
});

test('says when a photo has no receipt text, or is not an image', async ({ page }) => {
  await page.goto(DEV);
  expect(await read(page, await receiptImage(page, []))).toEqual({ error: 'NoTextError' });
  expect(await read(page, Buffer.from('hello'))).toEqual({ error: 'NotAnImageError' });
});

test('says when the reader cannot be downloaded', async ({ page }) => {
  await page.context().route('**/ocr/**', (r) => r.abort());
  await page.goto(DEV);
  expect(await read(page, await receiptImage(page, DINNER))).toEqual({ error: 'ReaderUnavailableError' });
});
