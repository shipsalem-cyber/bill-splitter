import { newReceipt, receiptProblems, splitReceipt } from './receipt';
import { PEOPLE, dinner, randomPeople, randomReceipt, receipt, seeded } from './test-helpers';

const ALL = ['ali', 'sara', 'omar'];

test('splits the total equally between the people who shared it', () => {
  expect(splitReceipt(receipt({ totalCents: 3000, personIds: ALL, payerId: 'ali' }), PEOPLE)).toEqual({ ali: 1000, sara: 1000, omar: 1000 });
  expect(splitReceipt(receipt({ totalCents: 3000, personIds: ['omar'], payerId: 'ali' }), PEOPLE)).toEqual({ ali: 0, sara: 0, omar: 3000 });
});

test('a typed amount is kept, and the others share the rest', () => {
  expect(splitReceipt(dinner(), PEOPLE)).toEqual({ ali: 1125, sara: 1125, omar: 1750 });
  expect(splitReceipt(receipt({ totalCents: 3000, personIds: ALL, fixed: { ali: 0 }, payerId: 'ali' }), PEOPLE)).toEqual({ ali: 0, sara: 1500, omar: 1500 });
});

test('leftover cents are never lost', () => {
  expect(splitReceipt(receipt({ totalCents: 100, personIds: ['omar', 'sara', 'ali'], payerId: 'ali' }), PEOPLE)).toEqual({ ali: 34, sara: 33, omar: 33 });
});

test('lists what is still missing', () => {
  expect(receiptProblems(newReceipt('2026-12-26'))).toEqual(['no-total', 'no-sharers', 'no-payer']);
  expect(receiptProblems(dinner({ totalCents: 0, fixed: {} }))).toEqual(['no-total']);
  expect(receiptProblems(dinner({ unsure: true }))).toEqual(['unsure']);
  expect(receiptProblems(dinner())).toEqual([]);
});

test('typed amounts that do not fit the total are never split', () => {
  const over = dinner({ fixed: { omar: 4001 } });
  expect(receiptProblems(over)).toEqual(['amounts']);
  expect(() => splitReceipt(over, PEOPLE)).toThrow();
  expect(receiptProblems(dinner({ personIds: ['ali', 'omar'], fixed: { ali: 1000, omar: 1000 } }))).toEqual(['amounts']);
  expect(receiptProblems(dinner({ personIds: ['ali', 'omar'], fixed: { ali: 1000, omar: 3000 } }))).toEqual([]);
});

test('5,000 random receipts add up to the cent', () => {
  const r = seeded(1);
  for (let i = 0; i < 5000; i++) {
    const people = randomPeople(r);
    const rec = randomReceipt(r, people);
    const shares = Object.values(splitReceipt(rec, people));
    if (shares.reduce((a, b) => a + b, 0) !== rec.totalCents || shares.some((s) => s < 0)) throw new Error(`case ${i}: ${JSON.stringify(rec)}`);
  }
});
