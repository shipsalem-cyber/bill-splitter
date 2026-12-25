import { settleTrip, settlementMessage } from './settle';
import { dinner, item, lunch, randomPeople, randomReceipt, receipt, seeded, trip } from './test-helpers';

test('settles the trip from the design', () => {
  const s = settleTrip(trip());
  expect(s.total).toBe(7000);
  expect(s.balances.map((b) => [b.personId, b.paid, b.share, b.balance])).toEqual([
    ['ali', 3000, 2125, 875], ['sara', 0, 2125, -2125], ['omar', 4000, 2750, 1250],
  ]);
  expect(s.balances[1].byReceipt).toEqual([{ receiptId: 'dinner', share: 1125 }, { receiptId: 'lunch', share: 1000 }]);
  expect(s.payments).toEqual([{ from: 'sara', to: 'omar', cents: 1250 }, { from: 'sara', to: 'ali', cents: 875 }]);
});

test('writes the message to send to friends', () => {
  const t = trip();
  expect(settlementMessage(t, settleTrip(t))).toBe('Beach weekend: 70.00\nSara pays Omar 12.50\nSara pays Ali 8.75');
});

test('says so when nobody owes anything', () => {
  const t = trip({ receipts: [receipt({ payerId: 'ali', items: [item('a', 500, ['ali'])] })] });
  expect(settlementMessage(t, settleTrip(t))).toBe('Beach weekend: 5.00\nEveryone is settled up');
});

test('leaves unfinished receipts out and says so', () => {
  const one = trip({ receipts: [dinner(), lunch(), receipt({ id: 'x' })] });
  expect(settleTrip(one).total).toBe(7000);
  expect(settleTrip(one).unfinishedIds).toEqual(['x']);
  expect(settlementMessage(one, settleTrip(one))).toMatch(/\n1 unfinished receipt not included$/);
  const two = trip({ receipts: [dinner(), receipt({ id: 'x' }), receipt({ id: 'y' })] });
  expect(settlementMessage(two, settleTrip(two))).toMatch(/\n2 unfinished receipts not included$/);
});

test('2,000 random trips settle exactly, with few payments', () => {
  const r = seeded(2);
  for (let i = 0; i < 2000; i++) {
    const people = randomPeople(r);
    const t = trip({ people, receipts: Array.from({ length: r.int(1, 6) }, () => randomReceipt(r, people)) });
    const s = settleTrip(t);
    const left = new Map(s.balances.map((b) => [b.personId, b.balance]));
    const sum = [...left.values()].reduce((a, b) => a + b, 0);
    for (const p of s.payments) {
      left.set(p.from, left.get(p.from)! + p.cents);
      left.set(p.to, left.get(p.to)! - p.cents);
    }
    const ok = sum === 0 && [...left.values()].every((v) => v === 0) && s.payments.every((p) => p.cents > 0) && s.payments.length <= people.length - 1;
    if (!ok) throw new Error(`case ${i}: ${JSON.stringify(t)}`);
  }
});

test('the message does not claim everyone is settled when no receipt is finished', () => {
  const t = trip({ receipts: [receipt()] });
  expect(settlementMessage(t, settleTrip(t))).toBe('Beach weekend: 0.00\nNothing to settle yet\n1 unfinished receipt not included');
});
