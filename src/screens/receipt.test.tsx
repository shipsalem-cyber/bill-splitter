import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../App';
import { addReceipt, deleteTrip, getPhoto, getTrip, listTrips, putTrip, updateTrip } from '../storage';
import { dinner, receipt, trip } from '../test-helpers';
import type { Receipt } from '../types';

beforeEach(async () => { for (const t of await listTrips()) await deleteTrip(t.id); });
afterEach(() => vi.restoreAllMocks());

const open = (hash: string) => { window.location.hash = hash; render(<App />); return userEvent.setup(); };
const openReceipt = async (r: Receipt) => {
  await putTrip(trip({ receipts: [r] }));
  const user = open(`#/trip/trip/receipt/${r.id}`);
  await screen.findByLabelText(/^Total/);
  return user;
};
const saved = async () => (await getTrip('trip'))!.receipts[0];
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const shared = (name: string) => within(screen.getByRole('group', { name: 'Who shared it?' })).getByRole('button', { name });
const paid = (name: string) => within(screen.getByRole('group', { name: 'Who paid?' })).getByRole('button', { name });
const amount = (name: string) => screen.findByLabelText(`${name}'s amount`);

test('a dinner typed in by hand reaches the trip page', async () => {
  await putTrip(trip({ receipts: [] }));
  const user = open('#/trip/trip');
  await user.click(await screen.findByRole('button', { name: 'Type it in' }));
  await user.type(await screen.findByLabelText('Total (USD)'), '40');
  await user.type(screen.getByLabelText('Receipt name'), 'Dinner');
  await user.click(shared('Everyone'));
  expect(await amount('Ali')).toHaveAttribute('placeholder', '13.34');
  await user.type(await amount('Omar'), '17.50');
  await waitFor(() => expect(screen.getByLabelText("Ali's amount")).toHaveAttribute('placeholder', '11.25'));
  await user.click(paid('Omar'));
  await user.click(button('Done'));
  const row = await screen.findByRole('link', { name: /Dinner/ });
  expect(row).toHaveTextContent('Omar paid');
  expect(row).toHaveTextContent('40.00');
  expect(await saved()).toMatchObject({ totalCents: 4000, fixed: { omar: 1750 } });
});

test('clearing a typed amount goes back to an equal share', async () => {
  const user = await openReceipt(dinner());
  await user.clear(await amount('Omar'));
  await waitFor(async () => expect((await saved()).fixed).toEqual({}));
});

test('taking someone off forgets their amount', async () => {
  const user = await openReceipt(dinner());
  await user.click(shared('Omar'));
  await waitFor(async () => expect(await saved()).toMatchObject({ personIds: ['ali', 'sara'], fixed: {} }));
});

test('says what is missing, one thing at a time', async () => {
  const user = await openReceipt(receipt({ id: 'r' }));
  const expectAlert = async (text: string) => { await user.click(button('Done')); await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(text)); };
  await expectAlert('Enter the total');
  await user.type(screen.getByLabelText(/^Total/), '10');
  await expectAlert('Choose who shared it');
  await user.click(shared('Ali'));
  await expectAlert('Choose who paid');
});

test('typed amounts that do not fit are explained and block Done', async () => {
  const user = await openReceipt(dinner({ fixed: {} }));
  await user.type(await amount('Omar'), '45');
  expect(await screen.findByText('The typed amounts are 5.00 over the total')).toBeVisible();
  await user.click(button('Done'));
  expect(await screen.findByRole('alert')).toHaveTextContent('5.00 over the total');
});

test('an unclear total or amount is never saved as a number', async () => {
  const user = await openReceipt(dinner({ fixed: {} }));
  await user.type(await amount('Omar'), '3.5O');
  await user.click(button('Done'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Fix the highlighted amount first');
  await user.clear(screen.getByLabelText(/^Total/));
  await user.type(screen.getByLabelText(/^Total/), '4x');
  await waitFor(async () => expect((await saved()).totalCents).toBeNull());
});

test('deleting a receipt also deletes its photo', async () => {
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:photo');
  vi.spyOn(URL, 'revokeObjectURL').mockReturnValue();
  await putTrip(trip({ receipts: [] }));
  await addReceipt('trip', dinner(), new Blob(['x'], { type: 'image/jpeg' }));
  const user = open('#/trip/trip/receipt/dinner');
  await screen.findByRole('button', { name: 'Zoom photo' });
  await user.click(button('Delete receipt'));
  await user.click(button('Delete'));
  expect(await screen.findByText('No receipts yet.')).toBeVisible();
  expect(await getPhoto('dinner')).toBeNull();
});

test('someone removed in another tab cannot be put on a receipt or chosen as payer', async () => {
  const user = await openReceipt(receipt({ id: 'r', totalCents: 350 }));
  await updateTrip('trip', (t) => ({ ...t, people: t.people.filter((p) => p.id !== 'sara') }));
  await user.click(shared('Sara'));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Sara' })).toBeNull());
  expect((await saved()).personIds).toEqual([]);
  await updateTrip('trip', (t) => ({ ...t, people: t.people.filter((p) => p.id !== 'omar') }));
  await user.click(paid('Omar'));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Omar' })).toBeNull());
  expect((await saved()).payerId).toBeNull();
});
