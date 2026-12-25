import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../App';
import { deleteTrip, getTrip, listTrips, putTrip } from '../storage';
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
  await user.click(within(screen.getByRole('group', { name: 'Delete this trip and its receipts?' })).getByRole('button', { name: 'Delete' }));
  expect(await screen.findByRole('link', { name: 'New trip' })).toBeVisible();
  expect(await getTrip('trip')).toBeNull();
});

test('says when a trip does not exist', async () => {
  open('#/trip/nope');
  expect(await screen.findByText('Trip not found')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Back to trips' })).toHaveAttribute('href', '#/');
});
