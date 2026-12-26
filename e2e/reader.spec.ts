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
  expect(result).toEqual({ totalCents: 3500, sure: true });
  expect(elsewhere).toEqual([]);
});

test('says when a photo has no receipt text, or is not an image', async ({ page }) => {
  await page.goto(DEV);
  expect(await read(page, await receiptImage(page, []))).toEqual({ result: { totalCents: null, sure: false } });
  expect(await read(page, Buffer.from('hello'))).toEqual({ error: 'NotAnImageError' });
});

test('says when the reader cannot be downloaded', async ({ page }) => {
  await page.context().route('**/ocr/**', (r) => r.abort());
  await page.goto(DEV);
  expect(await read(page, await receiptImage(page, DINNER))).toEqual({ error: 'ReaderUnavailableError' });
});

test('reads the total of a receipt with a shadow across the paper', async ({ page }) => {
  await page.goto(DEV);
  const image = await receiptImage(page, ['HARBOUR KITCHEN', 'Tel 555 0199', 'Margherita pizza 18.50', '2 Cheeseburger 28.00', 'Caesar salad 12.25', 'Sparkling water 4.50', 'Subtotal 63.25', 'Tax 5.70', 'TOTAL 68.95'], { width: 1500, shadow: 0.6 });
  const { result } = await read(page, image);
  expect(result.totalCents).toBe(6895);
});

test('says so when only the language file cannot be downloaded', async ({ page }) => {
  await page.context().route('**/eng.traineddata.gz', (r) => r.abort());
  await page.goto(DEV);
  expect(await read(page, await receiptImage(page, DINNER))).toEqual({ error: 'ReaderUnavailableError' });
});

test('reads a Thai receipt', async ({ page }) => {
  await page.goto(DEV);
  const image = await receiptImage(page, ['ร้านอาหารริมทะเล', 'ข้าวผัดกุ้ง 120.00', 'ข้าวเหนียวมะม่วง 95.00', 'Coke 35.00', 'รวมเงิน 250.00', 'ค่าบริการ 25.00', 'ภาษีมูลค่าเพิ่ม 19.25', 'ยอดรวมสุทธิ 294.25']);
  const { result } = await read(page, image);
  expect(result).toEqual({ totalCents: 29425, sure: true });
});
