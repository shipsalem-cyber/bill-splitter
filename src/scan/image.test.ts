import { evenLight, fitWithin, stretchContrast } from './image';

const gray = (...values: number[]) => new Uint8ClampedArray(values.flatMap((v) => [v, v, v, 255]));
const reds = (p: Uint8ClampedArray) => Array.from(p).filter((_, i) => i % 4 === 0);

test('stretches a dull photo to full contrast', () => {
  const p = gray(...Array.from({ length: 101 }, (_, i) => 100 + i / 2));
  stretchContrast(p);
  expect(reds(p)[0]).toBe(0);
  expect(reds(p)[100]).toBe(255);
  expect(reds(p)[50]).toBeGreaterThan(110);
  expect(reds(p)[50]).toBeLessThan(145);
});

test('turns color into gray and keeps opacity', () => {
  const p = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255, 255]);
  stretchContrast(p);
  expect(p[0]).toBe(p[1]);
  expect(p[1]).toBe(p[2]);
  expect(p[3]).toBe(255);
});

test('leaves a single-color image alone', () => {
  const p = gray(120, 120, 120);
  stretchContrast(p);
  expect(reds(p)).toEqual([120, 120, 120]);
  stretchContrast(new Uint8ClampedArray());
});

test('shrinks only very large photos and keeps their shape', () => {
  expect(fitWithin(6000, 3000, 3000)).toEqual({ width: 3000, height: 1500 });
  expect(fitWithin(800, 1200, 3000)).toEqual({ width: 800, height: 1200 });
  expect(fitWithin(10, 9000, 3000)).toEqual({ width: 3, height: 3000 });
});

test('removes a shadow, so paper is bright and print is dark everywhere', () => {
  const [w, h] = [320, 64];
  const p = new Uint8ClampedArray(w * h * 4);
  const isPrint = (x: number, y: number) => x % 16 < 3 && y % 16 < 8;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const light = 0.3 + (0.7 * x) / w;
      const v = (isPrint(x, y) ? 60 : 240) * light;
      p.set([v, v, v, 255], (y * w + x) * 4);
    }
  }
  evenLight(p, w, h);
  let darkestPaper = 255;
  let brightestPrint = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = p[(y * w + x) * 4];
      if (isPrint(x, y)) brightestPrint = Math.max(brightestPrint, v);
      else darkestPaper = Math.min(darkestPaper, v);
    }
  }
  expect(brightestPrint).toBeLessThan(100);
  expect(darkestPaper).toBeGreaterThan(200);
});

test('an all-black image survives light correction', () => {
  const p = gray(0, 0, 0, 0);
  evenLight(p, 2, 2);
  expect(reds(p)).toEqual([0, 0, 0, 0]);
});
