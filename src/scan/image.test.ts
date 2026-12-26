import { evenLight, fitWithin, readingSize, removeTableLines, stretchContrast } from './image';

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

test('small images are enlarged for reading, large ones shrunk', () => {
  expect(readingSize(463, 650)).toEqual({ width: 1389, height: 1950 });
  expect(readingSize(1000, 1000)).toEqual({ width: 2000, height: 2000 });
  expect(readingSize(2000, 2000)).toEqual({ width: 2000, height: 2000 });
  expect(readingSize(6000, 3000)).toEqual({ width: 3000, height: 1500 });
  expect(readingSize(100, 2900)).toEqual({ width: 103, height: 3000 });
});

test('removes thin table lines, and keeps print and thick bars', () => {
  const [w, h] = [300, 300];
  const inBox = (x: number, y: number, x0: number, y0: number, x1: number, y1: number) => x >= x0 && x < x1 && y >= y0 && y < y1;
  const line = (x: number, y: number) => inBox(x, y, 0, 100, 300, 102) || inBox(x, y, 200, 0, 202, 300);
  const print = (x: number, y: number) => inBox(x, y, 50, 40, 60, 43) || inBox(x, y, 50, 40, 52, 48);
  const bar = (x: number, y: number) => inBox(x, y, 0, 220, 190, 250);
  const p = gray(...Array.from({ length: w * h }, (_, i) => (line(i % w, Math.floor(i / w)) || print(i % w, Math.floor(i / w)) || bar(i % w, Math.floor(i / w)) ? 0 : 255)));
  removeTableLines(p, w, h);
  const at = (x: number, y: number) => p[(y * w + x) * 4];
  expect([at(10, 100), at(150, 101), at(200, 20), at(201, 280)]).toEqual([255, 255, 255, 255]);
  expect([at(50, 47), at(59, 42), at(100, 235)]).toEqual([0, 0, 0]);
});

test('upright strokes of letters survive in a short, wide picture', () => {
  const [w, h] = [900, 300];
  const p = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 100; y < 130; y++) p.fill(0, (y * w + 50) * 4, (y * w + 54) * 4);
  removeTableLines(p, w, h);
  expect(p[(115 * w + 51) * 4]).toBe(0);
});
