import { expect, test, type Page } from '@playwright/test';
import { DINNER, receiptImage } from './receipt-image';

const APP = 'http://localhost:5198';

async function newTrip(page: Page) {
  await page.goto(APP);
  await page.getByRole('link', { name: 'New trip' }).click();
  await page.getByLabel('Trip name').fill('Beach weekend');
  await page.getByLabel('Person 1').fill('Ali');
  await page.getByLabel('Person 2').fill('Sara');
  await page.getByRole('button', { name: 'Add person' }).click();
  await page.getByLabel('Person 3').fill('Omar');
  await page.getByRole('button', { name: 'Create trip' }).click();
  await expect(page.getByRole('heading', { name: 'Beach weekend' })).toBeVisible();
}
const png = (name: string, buffer: Buffer) => ({ name, mimeType: 'image/png', buffer });
const noSidewaysScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
/** Every control stays inside the page's own padding. */
const nothingSticksOut = async (page: Page) =>
  expect(await page.evaluate(() => {
    const main = document.querySelector('main')!.getBoundingClientRect();
    return [...document.querySelectorAll('main input:not(.sr-only), main button:not(.back), main .button')]
      .filter((e) => e.getBoundingClientRect().right > main.right - 15.5).map((e) => e.outerHTML.slice(0, 80));
  })).toEqual([]);

test('from a saved photo to who pays whom', async ({ page }, info) => {
  const errors: string[] = [];
  const elsewhere: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.context().on('request', (r) => { if (!r.url().startsWith(APP) && !/^(blob|data):/.test(r.url())) elsewhere.push(r.url()); });
  const look = async (name: string) => {
    for (const width of [320, 375, 1280]) {
      await page.setViewportSize({ width, height: 812 });
      await noSidewaysScroll(page);
      await nothingSticksOut(page);
    }
    await page.setViewportSize({ width: 375, height: 812 });
    await page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true });
  };

  await newTrip(page);
  await look('1-trip');
  await page.getByLabel('Choose from device').setInputFiles(png('dinner.png', await receiptImage(page, DINNER)));
  await expect(page.getByLabel('Item 1 name')).toHaveValue('Pizza');
  await expect(page.getByLabel('Item 2 price')).toHaveValue('14.00');
  await expect(page.getByLabel('Receipt total')).toHaveValue('35.00');
  await page.getByLabel('Receipt name').fill('Dinner');
  await look('2-items');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Ali, Pizza' }).click();
  await page.getByRole('button', { name: 'Sara, Pizza' }).click();
  await page.getByRole('button', { name: 'Omar, Burger' }).click();
  await look('3-who');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Custom' }).click();
  await page.getByLabel('Tip amount').fill('5');
  await page.getByRole('button', { name: 'Omar' }).click();
  await expect(page.getByRole('list', { name: 'Shares' })).toContainText('17.50');
  await look('4-tip');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('link', { name: /Dinner/ })).toContainText('40.00');
  await look('5-trip');
  await page.getByRole('link', { name: 'Settle up' }).click();
  await expect(page.getByRole('list', { name: 'Payments' })).toContainText('Ali pays Omar11.25');
  await expect(page.getByRole('list', { name: 'Payments' })).toContainText('Sara pays Omar11.25');
  await look('6-settle');

  expect(errors).toEqual([]);
  expect(elsewhere).toEqual([]);
});

test('works offline after the first scan, and keeps the trip', async ({ page, context }) => {
  await newTrip(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await page.getByLabel('Choose from device').setInputFiles([
    png('a.png', await receiptImage(page, DINNER)), png('b.png', await receiptImage(page, ['Tea 2.00', 'TOTAL 2.00'])),
  ]);
  await expect(page.getByText('Unfinished')).toHaveCount(2);

  await context.setOffline(true);
  const url = page.url();
  await page.close();
  const again = await context.newPage();
  await again.goto(url);
  await expect(again.getByText('Unfinished')).toHaveCount(2);
  await again.getByLabel('Choose from device').setInputFiles(png('c.png', await receiptImage(again, ['Soup 4.50', 'TOTAL 4.50'])));
  await expect(again.getByLabel('Item 1 name')).toHaveValue('Soup');
  await expect(again.getByLabel('Item 1 price')).toHaveValue('4.50');
});
