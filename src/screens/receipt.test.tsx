import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../App';
import { deleteTrip, getTrip, listTrips, putTrip, updateTrip } from '../storage';
import { dinner, item, receipt, trip } from '../test-helpers';
import type { Receipt } from '../types';

beforeEach(async () => { for (const t of await listTrips()) await deleteTrip(t.id); });

const open = (hash: string) => { window.location.hash = hash; const view = render(<App />); return { user: userEvent.setup(), ...view }; };
const openReceipt = async (r: Receipt) => { await putTrip(trip({ receipts: [r] })); return open(`#/trip/trip/receipt/${r.id}`); };
const saved = async () => (await getTrip('trip'))!.receipts[0];
const button = (name: string | RegExp) => screen.getByRole('button', { name });

test('a dinner typed in by hand reaches the trip page', async () => {
  await putTrip(trip({ receipts: [] }));
  const { user } = open('#/trip/trip');
  await user.click(await screen.findByRole('button', { name: 'Type it in' }));
  await user.type(await screen.findByLabelText('Receipt name'), 'Dinner');
  await user.type(screen.getByLabelText('Item 1 name'), 'Pizza');
  await user.type(screen.getByLabelText('Item 1 price'), '18');
  await user.click(button('Add item'));
  await user.type(await screen.findByLabelText('Item 2 name'), 'Burger');
  await user.type(screen.getByLabelText('Item 2 price'), '14.00');
  await user.type(screen.getByLabelText('Tax'), '3');
  await user.click(button('Next'));

  await user.click(await screen.findByRole('button', { name: 'Ali, Pizza' }));
  await user.click(button('Sara, Pizza'));
  await user.click(button('Omar, Burger'));
  await user.click(button('Next'));

  await user.click(await screen.findByRole('button', { name: 'Custom' }));
  await user.type(screen.getByLabelText('Tip amount'), '5');
  await user.click(button('Omar'));
  const preview = await screen.findByRole('list', { name: 'Shares' });
  await waitFor(() => expect(preview).toHaveTextContent('Ali11.25Sara11.25Omar17.50'));
  await user.click(button('Done'));

  const row = await screen.findByRole('link', { name: /Dinner/ });
  expect(row).toHaveTextContent('Omar paid');
  expect(row).toHaveTextContent('40.00');
});

test('an unclear price is never saved as a number', async () => {
  const { user } = await openReceipt(receipt({ id: 'r', items: [item('Coke', null, ['ali'])] }));
  await user.type(await screen.findByLabelText('Item 1 price'), '3.5O');
  expect(screen.getByText('Enter a price like 3.50')).toBeVisible();
  await user.click(button('Next'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Fix the highlighted price first');
  expect((await saved()).items[0].cents).toBeNull();
});

test('an unclear tax cannot be skipped', async () => {
  const { user } = await openReceipt(receipt({ id: 'r', items: [item('Coke', 350, [])] }));
  await user.type(await screen.findByLabelText('Tax'), 'abc');
  await user.click(button('Next'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Fix the highlighted price first');
});

test('a missing price blocks the next step', async () => {
  const { user } = await openReceipt(receipt({ id: 'r', items: [item('Coke', null, [])] }));
  await user.click(await screen.findByRole('button', { name: 'Next' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Every item needs a price');
});

test('warns about a difference from the receipt total and asks before going on', async () => {
  const { user } = await openReceipt(dinner({ id: 'r', printedTotalCents: 3850, payerId: null }));
  expect(await screen.findByText('Items are 3.50 short of the total')).toBeVisible();
  await user.click(button('Next'));
  await user.click(await screen.findByRole('button', { name: 'Continue anyway' }));
  expect(await screen.findByRole('heading', { name: 'Who had what' })).toBeVisible();
  expect((await saved()).mismatchAccepted).toBe(true);
});

test('says when the items are over the total', async () => {
  await openReceipt(dinner({ id: 'r', printedTotalCents: 3000 }));
  expect(await screen.findByText('Items are 5.00 over the total')).toBeVisible();
});

test('a discount larger than the items blocks the next step', async () => {
  const { user } = await openReceipt(receipt({ id: 'r', items: [item('Tea', 500, ['ali'])], discountCents: 600 }));
  await user.click(await screen.findByRole('button', { name: 'Next' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('The discount is more than the items');
});

test('Everyone shares an item, and every item needs someone', async () => {
  const { user } = await openReceipt(receipt({ id: 'r', items: [item('Pizza', 900, []), item('Tea', 100, [])] }));
  await user.click(await screen.findByRole('button', { name: 'Next' }));
  await user.click(await screen.findByRole('button', { name: 'Everyone, Pizza' }));
  await waitFor(async () => expect((await saved()).items[0].personIds).toEqual(['ali', 'sara', 'omar']));
  await user.click(button('Next'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Choose who had: Tea');
});

test('separates a line that covers two units', async () => {
  const { user } = await openReceipt(receipt({ id: 'r', items: [item('2 Burger', 2800, [], 2)] }));
  await user.click(await screen.findByRole('button', { name: 'Separate into 2, 2 Burger' }));
  await waitFor(() => expect(screen.getByLabelText('Item 2 name')).toHaveValue('Burger'));
  expect(screen.getByLabelText('Item 1 price')).toHaveValue('14.00');
});

test('fixing a doubtful line clears its warning', async () => {
  const { user } = await openReceipt(receipt({ id: 'r', items: [{ ...item('C0ke', null, []), doubtful: true }] }));
  expect(await screen.findByText('Check this line')).toBeVisible();
  await user.type(screen.getByLabelText('Item 1 price'), '3.50');
  await waitFor(() => expect(screen.queryByText('Check this line')).toBeNull());
});

test('leaving halfway keeps everything', async () => {
  const first = await openReceipt(receipt({ id: 'r' }));
  await first.user.type(await screen.findByLabelText('Receipt name'), 'Cafe');
  await first.user.click(button('Add item'));
  await first.user.type(await screen.findByLabelText('Item 1 name'), 'Tea');
  await waitFor(async () => expect((await saved()).items[0].name).toBe('Tea'));
  first.unmount();
  open('#/trip/trip/receipt/r');
  expect(await screen.findByLabelText('Receipt name')).toHaveValue('Cafe');
  expect(screen.getByLabelText('Item 1 name')).toHaveValue('Tea');
});

test('asks before deleting a receipt', async () => {
  const { user } = await openReceipt(dinner());
  await user.click(await screen.findByRole('button', { name: 'Delete receipt' }));
  await user.click(within(screen.getByRole('group', { name: 'Delete this receipt?' })).getByRole('button', { name: 'Delete' }));
  expect(await screen.findByText('No receipts yet.')).toBeVisible();
});

test('says when a receipt does not exist', async () => {
  await putTrip(trip());
  open('#/trip/trip/receipt/nope');
  expect(await screen.findByText('Receipt not found')).toBeVisible();
});

test('someone removed in another tab cannot be put on an item or chosen as payer', async () => {
  const { user } = await openReceipt(receipt({ id: 'r', items: [item('Coke', 350, [])] }));
  await user.click(await screen.findByRole('button', { name: 'Next' }));
  await screen.findByRole('button', { name: 'Sara, Coke' });
  await updateTrip('trip', (t) => ({ ...t, people: t.people.filter((p) => p.id !== 'sara') }));
  await user.click(button('Sara, Coke'));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Sara, Coke' })).toBeNull());
  expect((await saved()).items[0].personIds).toEqual([]);
  await user.click(button('Ali, Coke'));
  await user.click(button('Next'));
  await screen.findByRole('heading', { name: 'Tip and payer' });
  await updateTrip('trip', (t) => ({ ...t, people: t.people.filter((p) => p.id !== 'omar') }));
  await user.click(button('Omar'));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Omar' })).toBeNull());
  expect((await saved()).payerId).toBeNull();
});
