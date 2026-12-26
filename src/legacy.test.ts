import { convertReceipt } from './legacy';
import { receiptProblems, splitReceipt } from './receipt';
import { PEOPLE, line, old } from './test-helpers';

test('a finished receipt keeps every share to the cent', () => {
  const r = convertReceipt(old(), PEOPLE);
  expect(r).toEqual({ id: 'dinner', name: 'Dinner', date: '2026-12-24', totalCents: 4000, unsure: false, personIds: ['ali', 'sara', 'omar'], fixed: { ali: 1125, sara: 1125, omar: 1750 }, payerId: 'omar', imageHash: 'abc' });
  expect(splitReceipt(r, PEOPLE)).toEqual({ ali: 1125, sara: 1125, omar: 1750 });
});

test('an equal split needs no typed amounts', () => {
  const r = convertReceipt(old({ items: [line(3000, ['ali', 'sara', 'omar'])], taxCents: 0, printedTotalCents: null, tip: { kind: 'none' } }), PEOPLE);
  expect(r).toMatchObject({ totalCents: 3000, fixed: {}, personIds: ['ali', 'sara', 'omar'] });
});

test('people who had nothing are not on the converted receipt', () => {
  expect(convertReceipt(old({ items: [line(1000, ['ali'])], printedTotalCents: null }), PEOPLE)).toMatchObject({ personIds: ['ali'], totalCents: 1800 });
});

test('percent tips, included tax and discounts are counted as before', () => {
  expect(convertReceipt(old({ tip: { kind: 'percent', percent: 10 } }), PEOPLE).totalCents).toBe(3820);
  expect(convertReceipt(old({ taxIncluded: true, printedTotalCents: null, tip: { kind: 'none' }, discountCents: 200, serviceCents: 100 }), PEOPLE).totalCents).toBe(3100);
});

test('an unfinished receipt stays unfinished and keeps what is known', () => {
  const r = convertReceipt(old({ items: [line(1800, []), line(null, ['ali'])], payerId: null }), PEOPLE);
  expect(r).toMatchObject({ totalCents: 3500, unsure: true, personIds: [], payerId: null });
  expect(receiptProblems(r)).toContain('no-sharers');
  expect(convertReceipt(old({ items: [line(null, [])], printedTotalCents: null }), PEOPLE)).toMatchObject({ totalCents: null, unsure: false });
  // The items did not match the printed total and nobody had accepted that yet
  expect(receiptProblems(convertReceipt(old({ printedTotalCents: 9900 }), PEOPLE)).length).toBeGreaterThan(0);
});
