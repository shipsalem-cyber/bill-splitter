import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../App';
import { addReceipt, deleteTrip, getPhoto, getTrip, listTrips, putTrip } from '../storage';
import { receipt, trip } from '../test-helpers';

beforeEach(async () => { for (const t of await listTrips()) await deleteTrip(t.id); });

const open = (hash: string) => { window.location.hash = hash; render(<App />); return userEvent.setup(); };

test('creates a trip and opens it', async () => {
  const user = open('#/new');
  await user.type(await screen.findByLabelText('Trip name'), 'Beach weekend');
  await user.type(screen.getByLabelText('Person 1'), 'Ali');
  await user.type(screen.getByLabelText('Person 2'), 'Sara');
  await user.click(screen.getByRole('button', { name: 'Add person' }));
  await user.type(screen.getByLabelText('Person 3'), 'Omar');
  await user.click(screen.getByRole('button', { name: 'Create trip' }));
  expect(await screen.findByRole('heading', { name: 'Beach weekend' })).toBeVisible();
  expect(screen.getByText('Ali, Sara, Omar')).toBeVisible();
  expect((await listTrips())[0].currency).toBe('USD');
});

test('explains what is wrong with a new trip', async () => {
  const user = open('#/new');
  await user.click(await screen.findByRole('button', { name: 'Create trip' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Give the trip a name');
  await user.type(screen.getByLabelText('Trip name'), 'X');
  await user.type(screen.getByLabelText('Person 1'), 'Ali');
  await user.type(screen.getByLabelText('Person 2'), 'ali');
  await user.click(screen.getByRole('button', { name: 'Create trip' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Two people have the same name');
});

test('lists trips', async () => {
  await putTrip(trip());
  const user = open('#/');
  await user.click(await screen.findByRole('link', { name: /Beach weekend/ }));
  expect(await screen.findByRole('heading', { name: 'Beach weekend' })).toBeVisible();
});

test('shows receipts, marks unfinished ones, and totals only finished ones', async () => {
  await putTrip(trip({ receipts: [...trip().receipts, receipt({ id: 'x', name: 'Groceries', date: '2026-12-25' })] }));
  open('#/trip/trip');
  const dinnerRow = await screen.findByRole('link', { name: /Dinner/ });
  expect(dinnerRow).toHaveTextContent('Dec 24');
  expect(dinnerRow).toHaveTextContent('Omar paid');
  expect(dinnerRow).toHaveTextContent('40.00');
  expect(screen.getByRole('link', { name: /Groceries/ })).toHaveTextContent('Unfinished');
  expect(screen.getByText('Trip total').parentElement).toHaveTextContent('70.00');
});

test('only removes people who are not on a receipt', async () => {
  await putTrip(trip({ people: [...trip().people, { id: 'lena', name: 'Lena' }] }));
  const user = open('#/trip/trip');
  await user.click(await screen.findByText('People and settings'));
  await user.click(screen.getByRole('button', { name: 'Remove Ali' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Ali is on a receipt. Take them off it first.');
  await user.click(screen.getByRole('button', { name: 'Remove Lena' }));
  expect(await screen.findByText('Ali, Sara, Omar')).toBeVisible();
  await user.type(screen.getByLabelText('New person'), 'Noor');
  await user.click(screen.getByRole('button', { name: 'Add person' }));
  expect(await screen.findByText('Ali, Sara, Omar, Noor')).toBeVisible();
});

test('asks before deleting a trip', async () => {
  await putTrip(trip());
  const user = open('#/trip/trip');
  await user.click(await screen.findByText('People and settings'));
  await user.click(screen.getByRole('button', { name: 'Delete trip' }));
  expect(await getTrip('trip')).not.toBeNull();
  await user.click(within(screen.getByRole('group', { name: /^Delete “Beach weekend”/ })).getByRole('button', { name: 'Delete' }));
  expect(await screen.findByRole('link', { name: 'New trip' })).toBeVisible();
  expect(await getTrip('trip')).toBeNull();
});

test('says when a trip does not exist', async () => {
  open('#/trip/nope');
  expect(await screen.findByText('Trip not found')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Back to trips' })).toHaveAttribute('href', '#/');
});

test('deletes one trip from the list with its receipts and photos, and leaves the others alone', async () => {
  const photo = new Blob(['x'], { type: 'image/jpeg' });
  await putTrip(trip({ receipts: [] }));
  await putTrip(trip({ id: 'city', name: 'City break', receipts: [] }));
  await addReceipt('trip', receipt({ id: 'gone' }), photo);
  await addReceipt('city', receipt({ id: 'kept' }), photo);
  const user = open('#/');
  await user.click(await screen.findByRole('button', { name: 'Delete Beach weekend' }));
  const question = 'Delete “Beach weekend” with its 1 receipt and any photos? This can\'t be undone.';
  await user.click(within(screen.getByRole('group', { name: question })).getByRole('button', { name: 'Cancel' }));
  expect(await getTrip('trip')).not.toBeNull();
  await user.click(screen.getByRole('button', { name: 'Delete Beach weekend' }));
  await user.click(within(screen.getByRole('group', { name: question })).getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(screen.queryByRole('link', { name: /Beach weekend/ })).toBeNull());
  expect(await getTrip('trip')).toBeNull();
  expect(await getPhoto('gone')).toBeNull();
  expect(screen.getByRole('link', { name: /City break/ })).toBeVisible();
  expect((await getTrip('city'))!.receipts).toHaveLength(1);
  expect(await getPhoto('kept')).not.toBeNull();
});

test('says when a trip could not be deleted', async () => {
  await putTrip(trip());
  const user = open('#/');
  await user.click(await screen.findByRole('button', { name: 'Delete Beach weekend' }));
  const failing = vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(() => { throw new Error('no'); });
  await user.click(screen.getByRole('button', { name: 'Delete' }));
  expect(await screen.findByRole('alert')).toHaveTextContent("The trip couldn't be deleted. Try again.");
  failing.mockRestore();
  expect(await getTrip('trip')).not.toBeNull();
});
