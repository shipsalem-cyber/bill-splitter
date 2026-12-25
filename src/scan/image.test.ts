import { fitWithin, stretchContrast } from './image';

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
