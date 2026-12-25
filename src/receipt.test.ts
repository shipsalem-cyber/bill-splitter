import {
  changeAmounts, inferTaxIncluded, itemsTotal, receiptDifference, receiptProblems, receiptTotal, separateItem, splitReceipt,
} from './receipt';
import { PEOPLE, dinner, item, randomPeople, randomReceipt, receipt, seeded } from './test-helpers';

test('splits the dinner from the design', () => {
  expect(receiptTotal(dinner())).toBe(4000);
  expect(splitReceipt(dinner(), PEOPLE)).toEqual({ ali: 1125, sara: 1125, omar: 1750 });
});

test('leftover cents rotate between items', () => {
  const all = ['ali', 'sara', 'omar'];
  const r = receipt({ payerId: 'ali', items: [item('a', 100, all), item('b', 100, all)] });
  expect(splitReceipt(r, PEOPLE)).toEqual({ ali: 67, sara: 67, omar: 66 });
});

test('the order names were tapped does not change the split', () => {
  const r = (ids: string[]) => receipt({ payerId: 'ali', items: [item('a', 100, ids)] });
  expect(splitReceipt(r(['omar', 'sara', 'ali']), PEOPLE)).toEqual(splitReceipt(r(['ali', 'sara', 'omar']), PEOPLE));
});

test('people who had nothing owe nothing', () => {
  const r = receipt({ payerId: 'ali', taxCents: 100, items: [item('a', 100, ['omar'])] });
  expect(splitReceipt(r, PEOPLE)).toEqual({ ali: 0, sara: 0, omar: 200 });
});

test('a percent tip applies to the items before tax', () => {
  expect(receiptTotal(dinner({ tip: { kind: 'percent', percent: 10 } }))).toBe(3200 + 300 + 320);
});

test('included tax is not added again', () => {
  const r = receipt({ items: [item('a', 4000, ['ali'])], taxCents: 500, printedTotalCents: 4000 });
  expect(inferTaxIncluded(r)).toBe(true);
  expect(inferTaxIncluded({ ...r, printedTotalCents: 4500 })).toBe(false);
  expect(receiptTotal({ ...r, taxIncluded: true })).toBe(4000);
});

test('reports how far the items are from the printed total', () => {
  const r = dinner({ printedTotalCents: 3850 });
  expect(receiptDifference(r)).toBe(350);
  expect(receiptProblems(r)).toEqual(['mismatch']);
  expect(receiptProblems({ ...r, mismatchAccepted: true })).toEqual([]);
  expect(receiptDifference(dinner())).toBeNull();
});

test('lists what is still missing', () => {
  expect(receiptProblems(receipt())).toEqual(['no-items', 'no-payer']);
  expect(receiptProblems(receipt({ payerId: 'ali', items: [item('a', null, ['ali']), item('b', 5, [])] }))).toEqual(['missing-price', 'unassigned']);
  expect(receiptProblems(receipt({ payerId: 'ali', items: [item('a', 0, ['ali'])] }))).toEqual(['no-items']);
});

test('a discount larger than the items is never split', () => {
  const r = receipt({ payerId: 'ali', items: [item('a', 500, ['ali'])], discountCents: 600 });
  expect(receiptProblems(r)).toEqual(['discount-too-large']);
  expect(() => splitReceipt(r, PEOPLE)).toThrow();
});

test('separates a line that covers several units', () => {
  const parts = separateItem(item('2 Burger', 2801, ['ali'], 2));
  expect(parts.map((p) => [p.name, p.cents, p.quantity, p.personIds])).toEqual([
    ['Burger', 1401, 1, ['ali']], ['Burger', 1400, 1, ['ali']],
  ]);
  expect(new Set(parts.map((p) => p.id)).size).toBe(2);
  expect(separateItem(item('3x Tea', null, [], 3)).map((p) => [p.name, p.cents])).toEqual([['Tea', null], ['Tea', null], ['Tea', null]]);
});

test('5,000 random receipts add up to the cent', () => {
  const r = seeded(1);
  for (let i = 0; i < 5000; i++) {
    const people = randomPeople(r);
    const rec = randomReceipt(r, people);
    const shares = Object.values(splitReceipt(rec, people));
    const total = itemsTotal(rec) + (rec.taxIncluded ? 0 : rec.taxCents) + rec.serviceCents - rec.discountCents +
      (rec.tip.kind === 'amount' ? rec.tip.cents : rec.tip.kind === 'percent' ? Math.round((itemsTotal(rec) * rec.tip.percent) / 100) : 0);
    if (shares.reduce((a, b) => a + b, 0) !== total || shares.some((s) => s < 0)) throw new Error(`case ${i}: ${JSON.stringify(rec)}`);
  }
});

test('changing amounts re-checks the total and the tax', () => {
  const r = receipt({ items: [item('a', 4000, ['ali'])], taxCents: 500, printedTotalCents: 5000, mismatchAccepted: true });
  const fixed = changeAmounts(r, { printedTotalCents: 4000 });
  expect(fixed.taxIncluded).toBe(true);
  expect(fixed.mismatchAccepted).toBe(false);
});

test('a tax choice made by hand is kept', () => {
  const r = receipt({ items: [item('a', 4000, ['ali'])], taxCents: 500, printedTotalCents: 4000, taxIncluded: false, taxIncludedByHand: true });
  expect(changeAmounts(r, { discountCents: 0 }).taxIncluded).toBe(false);
});
