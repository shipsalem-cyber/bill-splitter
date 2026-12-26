import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../App';
import { makeBackup } from '../backup';
import { deleteTrip, getTrip, listTrips, putTrip } from '../storage';
import { receipt, trip } from '../test-helpers';

beforeEach(async () => { for (const t of await listTrips()) await deleteTrip(t.id); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const MESSAGE = 'Beach weekend: 70.00\nSara pays Omar 12.50\nSara pays Ali 8.75';
const open = (hash: string) => { window.location.hash = hash; render(<App />); return userEvent.setup(); };
const stub = (name: 'share' | 'clipboard', value: unknown) => Object.defineProperty(navigator, name, { value, configurable: true });
const backupFile = (text: string) => new File([text], 'b.json', { type: 'application/json' });

test('shows who pays whom, and how each share was made', async () => {
  await putTrip(trip());
  const user = open('#/trip/trip');
  await user.click(await screen.findByRole('link', { name: 'Settle up' }));
  const payments = await screen.findByRole('list', { name: 'Payments' });
  expect(payments).toHaveTextContent('Sara pays Omar12.50Sara pays Ali8.75');
  const sara = screen.getByText('Sara', { selector: 'summary *' }).closest('details')!;
  await user.click(within(sara).getByText('Sara'));
  expect(sara).toHaveTextContent('Paid 0.00, share 21.25');
  expect(sara).toHaveTextContent('Dinner11.25');
  expect(sara).toHaveTextContent('Lunch10.00');
  expect(within(sara).getByRole('link', { name: /Dinner/ })).toHaveAttribute('href', '#/trip/trip/receipt/dinner');
});

test('names receipts that are not included', async () => {
  await putTrip(trip({ receipts: [...trip().receipts, receipt({ name: 'Beach cafe' })] }));
  open('#/trip/trip/settle');
  expect(await screen.findByText('Beach cafe is unfinished and not included')).toBeVisible();
});

test('shares through the phone, and a closed share menu is not an error', async () => {
  await putTrip(trip());
  const user = open('#/trip/trip/settle');
  const share = vi.fn().mockRejectedValue(new DOMException('', 'AbortError'));
  stub('share', share);
  await user.click(await screen.findByRole('button', { name: 'Share' }));
  expect(share).toHaveBeenCalledWith({ text: MESSAGE });
  expect(screen.queryByText(/copied/i)).toBeNull();
  expect(screen.queryByRole('textbox')).toBeNull();
});

test('Share copies when there is no share menu', async () => {
  await putTrip(trip());
  const user = open('#/trip/trip/settle');
  const writeText = vi.fn().mockResolvedValue(undefined);
  stub('share', undefined);
  stub('clipboard', { writeText });
  await user.click(await screen.findByRole('button', { name: 'Share' }));
  expect(writeText).toHaveBeenCalledWith(MESSAGE);
  expect(await screen.findByText('Copied. Paste it into your group chat.')).toBeVisible();
});

test('shows the text to select when nothing else works', async () => {
  await putTrip(trip());
  const user = open('#/trip/trip/settle');
  stub('clipboard', undefined);
  await user.click(await screen.findByRole('button', { name: 'Copy' }));
  expect(await screen.findByRole('textbox', { name: 'Message' })).toHaveValue(MESSAGE);
});

test('saves a backup file', async () => {
  await putTrip(trip());
  let saved: Blob | undefined;
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (b: Blob) => { saved = b; return 'blob:x'; }, revokeObjectURL: () => {} }));
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const user = open('#/trip/trip');
  await user.click(await screen.findByText('People and settings'));
  await user.click(screen.getByRole('button', { name: 'Save backup' }));
  await waitFor(() => expect(click).toHaveBeenCalled());
  expect(saved!.size).toBeGreaterThan(100);
});

test('restores a backup, and refuses a damaged one', async () => {
  open('#/');
  const input = await screen.findByLabelText('Restore a backup');
  fireEvent.change(input, { target: { files: [backupFile('{broken')] } });
  expect(await screen.findByRole('alert')).toHaveTextContent("This backup can't be read. Your trips are unchanged.");
  fireEvent.change(input, { target: { files: [backupFile((await makeBackup(trip())).text)] } });
  expect(await screen.findByRole('link', { name: /Beach weekend/ })).toBeVisible();
});

test.each([['Replace', 1, 'Beach weekend'], ['Keep both', 2, 'Edited']])('a backup of a trip already here: %s', async (choice, count, original) => {
  await putTrip(trip({ name: 'Edited' }));
  const user = open('#/');
  fireEvent.change(await screen.findByLabelText('Restore a backup'), { target: { files: [backupFile((await makeBackup(trip())).text)] } });
  await user.click(await screen.findByRole('button', { name: choice }));
  await waitFor(async () => expect(await listTrips()).toHaveLength(count));
  await waitFor(async () => expect((await getTrip('trip'))!.name).toBe(original));
});

test('does not claim everyone is settled when no receipt is finished', async () => {
  await putTrip(trip({ receipts: [receipt({ name: 'Beach cafe' })] }));
  open('#/trip/trip/settle');
  expect(await screen.findByText('Nothing to settle yet')).toBeVisible();
  expect(screen.queryByText('Everyone is settled up')).toBeNull();
});
