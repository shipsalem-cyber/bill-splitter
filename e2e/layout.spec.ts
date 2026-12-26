import { expect, test, type Locator, type Page } from '@playwright/test';

const APP = 'http://localhost:5198/bill-splitter/';
const BACKUP = 'examples/Example beach weekend backup.json';
const TRIP = '#/trip/example-beach-weekend';

const sizes = [
  { name: 'small phone', width: 320, height: 568, beside: false },
  { name: 'phone', width: 375, height: 812, beside: false },
  { name: 'phone on its side', width: 812, height: 375, beside: true },
  { name: 'tablet', width: 768, height: 1024, beside: true },
  { name: 'tablet on its side', width: 1024, height: 768, beside: true },
  { name: 'laptop', width: 1366, height: 768, beside: true },
  { name: 'large screen', width: 1920, height: 1080, beside: true },
];

/** True when the second is in a column to the right of the first. */
async function sideBySide(left: Locator, right: Locator) {
  const [a, b] = [(await left.boundingBox())!, (await right.boundingBox())!];
  return b.x >= a.x + a.width;
}
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

for (const { name, width, height, beside } of sizes) {
  test(`every screen fits a ${name}`, async ({ page }) => {
    const look = async (screen: string) => {
      expect(await fits(page), `${screen} is wider than the screen`).toBe(true);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${width}-${screen}.png` });
    };
    await page.setViewportSize({ width, height });
    await page.goto(APP);
    await page.locator('input[type=file]').setInputFiles(BACKUP);
    await expect(page.getByRole('link', { name: /Example beach weekend/ })).toBeVisible();
    await look('1-trips');

    await page.goto(`${APP}#/new`);
    await expect(page.getByLabel('Trip name')).toBeVisible();
    await look('2-new');

    await page.goto(APP + TRIP);
    const dinner = page.getByRole('link', { name: /Dinner/ });
    await expect(dinner).toBeVisible();
    expect(await sideBySide(dinner, page.getByRole('link', { name: 'Settle up' }))).toBe(beside);
    for (const button of await page.locator('footer button, footer .button, footer .file-button').all()) {
      if (await button.isVisible()) expect((await button.boundingBox())!.height).toBeLessThan(90);
    }
    await look('3-trip');

    await dinner.click();
    const photo = page.getByRole('button', { name: 'Zoom photo' });
    await expect(photo).toBeVisible();
    expect(await sideBySide(photo, page.getByLabel('Total (THB)'))).toBe(beside);
    await look('4-receipt');
    await page.getByRole('button', { name: 'Done' }).scrollIntoViewIfNeeded();
    if (beside) await expect(photo).toBeInViewport({ ratio: 0.9 });

    await page.goto(`${APP}${TRIP}/settle`);
    const payments = page.getByRole('list', { name: 'Payments' });
    await expect(payments).toBeVisible();
    expect(await sideBySide(payments, page.getByRole('heading', { name: 'Each person' }))).toBe(beside);
    await look('5-settle');
  });
}

for (const touch of [true, false]) {
  test(`${touch ? 'a touch screen offers' : 'a laptop leaves out'} the camera button`, async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 }, hasTouch: touch, isMobile: touch });
    await page.goto(APP);
    await page.locator('input[type=file]').setInputFiles(BACKUP);
    await page.getByRole('link', { name: /Example beach weekend/ }).click();
    await expect(page.getByText('Choose from device')).toBeVisible();
    await expect(page.getByText('Take photo')).toBeVisible({ visible: touch });
    await page.close();
  });
}
