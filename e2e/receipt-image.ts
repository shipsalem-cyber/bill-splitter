import type { Page } from '@playwright/test';

/** Draws a receipt in the browser and returns it as a PNG. */
export async function receiptImage(page: Page, lines: string[], look: { width?: number; shadow?: number } = {}): Promise<Buffer> {
  const base64 = await page.evaluate(({ all, width = 900, shadow = 0 }) => {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = 160 + all.length * 64;
    const g = c.getContext('2d')!;
    g.fillStyle = '#e9e6df';
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#333';
    g.font = '36px Courier New, monospace';
    all.forEach((line, i) => {
      const y = 100 + i * 64;
      const at = line.lastIndexOf(' ');
      const price = /\d$/.test(line) ? line.slice(at + 1) : '';
      g.textAlign = 'left';
      g.fillText(price ? line.slice(0, at) : line, 70, y);
      g.textAlign = 'right';
      g.fillText(price, width - 70, y);
    });
    const dark = g.createLinearGradient(0, 0, c.width, c.height);
    dark.addColorStop(0, `rgba(0,0,0,${shadow})`);
    dark.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = dark;
    g.fillRect(0, 0, c.width, c.height);
    return c.toDataURL('image/png').split(',')[1];
  }, { all: lines, ...look });
  return Buffer.from(base64, 'base64');
}

export const DINNER = ['BEACH CAFE', 'Pizza 18.00', 'Burger 14.00', 'Tax 3.00', 'TOTAL 35.00', 'Thank you'];
