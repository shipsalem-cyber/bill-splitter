import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../App';
import { NoTextError, ReaderUnavailableError } from '../scan/reader';
import type { ScanResult } from '../scan/parse';
import { deleteTrip, getTrip, listTrips, putTrip } from '../storage';
import { trip } from '../test-helpers';

const read = vi.hoisted(() => vi.fn());
vi.mock('../scan/reader', async (original) => ({ ...(await original<object>()), createDeviceReader: () => ({ read, close: async () => {} }) }));

const tea: ScanResult = { items: [{ name: 'Tea', cents: 200, quantity: 1, doubtful: false }], taxCents: 0, serviceCents: 0, discountCents: 0, printedTotalCents: 200 };
const file = (name: string) => new File([name], name, { type: 'image/png' });

beforeEach(async () => {
  for (const t of await listTrips()) await deleteTrip(t.id);
  await putTrip(trip({ receipts: [] }));
  read.mockReset().mockResolvedValue(tea);
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:photo');
  vi.spyOn(URL, 'revokeObjectURL').mockReturnValue();
  window.location.hash = '#/trip/trip';
  render(<App />);
});
afterEach(() => vi.restoreAllMocks());
const choose = async (...files: File[]) => fireEvent.change(await screen.findByLabelText('Choose from device'), { target: { files } });

test('the camera and device buttons open the right pickers', async () => {
  const device = await screen.findByLabelText('Choose from device');
  expect(device).toHaveAttribute('multiple');
  expect(device).not.toHaveAttribute('capture');
  const camera = screen.getByLabelText('Take photo');
  expect(camera).toHaveAttribute('capture', 'environment');
  expect(camera).toHaveAttribute('accept', 'image/*');
});

test('one image opens for checking, beside its photo until confirmed', async () => {
  const user = userEvent.setup();
  await choose(file('a'));
  const photo = await screen.findByRole('button', { name: 'Zoom photo' });
  expect(screen.getByLabelText('Item 1 name')).toHaveValue('Tea');
  await user.click(photo);
  expect(screen.getByRole('button', { name: 'Shrink photo' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.click(await screen.findByRole('button', { name: 'Back' }));
  expect(await screen.findByLabelText('Item 1 name')).toBeVisible();
  expect(screen.queryByRole('button', { name: /photo/ })).toBeNull();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:photo');
});

test('several images stay on the trip page', async () => {
  await choose(file('a'), file('b'));
  await waitFor(() => expect(screen.getAllByText('Unfinished')).toHaveLength(2));
  expect(screen.getByRole('heading', { name: 'Beach weekend' })).toBeVisible();
});

test('shows progress, and leaving the page does not lose the receipt or pull the user back', async () => {
  let finish!: (r: ScanResult) => void;
  read.mockImplementation((_f: Blob, onProgress: (n: number) => void) => { onProgress(0.4); return new Promise((r) => { finish = r; }); });
  await choose(file('a'));
  expect(await screen.findByRole('progressbar')).toBeVisible();
  act(() => { window.location.hash = '#/'; });
  await screen.findByRole('heading', { name: 'Trips' });
  await act(async () => { finish(tea); });
  await waitFor(async () => expect((await getTrip('trip'))!.receipts).toHaveLength(1));
  expect(screen.getByRole('heading', { name: 'Trips' })).toBeVisible();
});

test('explains a photo with no text', async () => {
  read.mockRejectedValue(new NoTextError());
  await choose(file('blur.png'));
  expect(await screen.findByText('blur.png: No text found. Try a flatter, brighter photo.')).toBeVisible();
  expect(screen.getByLabelText('Take photo')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Type it in' })).toBeVisible();
});

test('offers to try again when the reader could not be downloaded', async () => {
  const user = userEvent.setup();
  read.mockRejectedValueOnce(new ReaderUnavailableError());
  await choose(file('a'));
  await user.click(await screen.findByRole('button', { name: 'Try again' }));
  expect(await screen.findByLabelText('Item 1 name')).toHaveValue('Tea');
});

test('asks before adding the same image again', async () => {
  const user = userEvent.setup();
  await choose(file('a'), file('a'));
  await user.click(await screen.findByRole('button', { name: 'Skip it' }));
  await waitFor(() => expect(screen.queryByRole('progressbar')).toBeNull());
  expect((await getTrip('trip'))!.receipts).toHaveLength(1);
});

test('a stuck reading can be cancelled, and typing stays available meanwhile', async () => {
  const user = userEvent.setup();
  read.mockImplementation(() => new Promise(() => {}));
  await choose(file('a'));
  await screen.findByRole('progressbar');
  expect(screen.getByRole('button', { name: 'Type it in' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Stop reading' }));
  read.mockResolvedValue(tea);
  await choose(file('b'));
  expect(await screen.findByLabelText('Item 1 name')).toHaveValue('Tea');
});

test('deleting a trip during the duplicate question does not block scanning elsewhere', async () => {
  const user = userEvent.setup();
  await putTrip(trip({ id: 'other', name: 'City', receipts: [] }));
  await choose(file('a'), file('a'));
  await screen.findByRole('button', { name: 'Skip it' });
  await user.click(screen.getByText('People and settings'));
  await user.click(screen.getByRole('button', { name: 'Delete trip' }));
  await user.click(screen.getByRole('button', { name: 'Delete' }));
  await screen.findByRole('heading', { name: 'Trips' });
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:photo');
  act(() => { window.location.hash = '#/trip/other'; });
  await screen.findByRole('heading', { name: 'City' });
  await choose(file('b'));
  expect(await screen.findByLabelText('Item 1 name')).toHaveValue('Tea');
});

test('a reading left behind in another trip can be stopped from here', async () => {
  const user = userEvent.setup();
  await putTrip(trip({ id: 'other', name: 'City', receipts: [] }));
  read.mockImplementationOnce(() => new Promise(() => {}));
  await choose(file('a'));
  await screen.findByRole('progressbar');
  act(() => { window.location.hash = '#/trip/other'; });
  await screen.findByRole('heading', { name: 'City' });
  await choose(file('b'));
  await user.click(await screen.findByRole('button', { name: 'Stop reading' }));
  await choose(file('b'));
  expect(await screen.findByLabelText('Item 1 name')).toHaveValue('Tea');
});

test('a scan with no readable total asks before going on', async () => {
  const user = userEvent.setup();
  read.mockResolvedValue({ ...tea, printedTotalCents: null });
  await choose(file('a'));
  expect(await screen.findByText("The total couldn't be read. Enter it to check the items.")).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(await screen.findByRole('group', { name: 'No total to check against' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Continue anyway' }));
  expect(await screen.findByRole('heading', { name: 'Who had what' })).toBeVisible();
});
