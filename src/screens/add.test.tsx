import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../App';
import { ReaderUnavailableError, type TotalScan } from '../scan/reader';
import { deleteTrip, getTrip, listTrips, putTrip } from '../storage';
import { trip } from '../test-helpers';

const read = vi.hoisted(() => vi.fn());
vi.mock('../scan/reader', async (original) => ({ ...(await original<object>()), createDeviceReader: () => ({ read, close: async () => {} }) }));

vi.mock('../scan/image', async (original) => ({ ...(await original<object>()), shrinkPhoto: async () => new Blob(['small'], { type: 'image/jpeg' }) }));

const tea: TotalScan = { totalCents: 200, sure: true };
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
const total = () => screen.getByLabelText(/^Total/);
const choose = async (...files: File[]) => fireEvent.change(await screen.findByLabelText('Choose from device'), { target: { files } });

test('the camera and device buttons open the right pickers', async () => {
  const device = await screen.findByLabelText('Choose from device');
  expect(device).toHaveAttribute('multiple');
  expect(device).not.toHaveAttribute('capture');
  const camera = screen.getByLabelText('Take photo');
  expect(camera).toHaveAttribute('capture', 'environment');
  expect(camera).toHaveAttribute('accept', 'image/*');
});

test('one image opens with its total and its photo, and the photo is still there later', async () => {
  const user = userEvent.setup();
  await choose(file('a'));
  await user.click(await screen.findByRole('button', { name: 'Zoom photo' }));
  expect(screen.getByRole('button', { name: 'Shrink photo' })).toBeVisible();
  expect(total()).toHaveValue('2.00');
  expect(screen.queryByText('Check the total against the photo')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Everyone' }));
  await user.click(within(screen.getByRole('group', { name: 'Who paid?' })).getByRole('button', { name: 'Ali' }));
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await user.click(await screen.findByRole('link', { name: /Ali paid/ }));
  expect(await screen.findByRole('button', { name: 'Zoom photo' })).toBeVisible();
});

test('a total nothing confirmed is pointed out until Done is pressed', async () => {
  const user = userEvent.setup();
  read.mockResolvedValue({ totalCents: 200, sure: false });
  await choose(file('a'));
  expect(await screen.findByText('Check the total against the photo')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Everyone' }));
  await user.click(within(screen.getByRole('group', { name: 'Who paid?' })).getByRole('button', { name: 'Ali' }));
  await waitFor(async () => expect((await getTrip('trip'))!.receipts[0]).toMatchObject({ payerId: 'ali', unsure: true }));
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await screen.findByRole('link', { name: /Ali paid/ });
  expect((await getTrip('trip'))!.receipts[0].unsure).toBe(false);
});

test('several images stay on the trip page', async () => {
  await choose(file('a'), file('b'));
  await waitFor(() => expect(screen.getAllByText('Unfinished')).toHaveLength(2));
  expect(screen.getByRole('heading', { name: 'Beach weekend' })).toBeVisible();
});

test('shows progress, and leaving the page does not lose the receipt or pull the user back', async () => {
  let finish!: (r: TotalScan) => void;
  read.mockImplementation((_f: Blob, onProgress: (n: number) => void) => { onProgress(0.4); return new Promise((r) => { finish = r; }); });
  await choose(file('a'));
  expect(await screen.findByRole('progressbar')).toBeVisible();
  act(() => { window.location.hash = '#/'; });
  await screen.findByRole('heading', { name: 'Trips' });
  await act(async () => { finish(tea); });
  await waitFor(async () => expect((await getTrip('trip'))!.receipts).toHaveLength(1));
  expect(screen.getByRole('heading', { name: 'Trips' })).toBeVisible();
});

test('asks for the total when it could not be read', async () => {
  read.mockResolvedValue({ totalCents: null, sure: false });
  await choose(file('blur.png'));
  expect(await screen.findByText('Type the total from the photo')).toBeVisible();
  expect(total()).toHaveValue('');
});

test('offers to try again when the reader could not be downloaded', async () => {
  const user = userEvent.setup();
  read.mockRejectedValueOnce(new ReaderUnavailableError());
  await choose(file('a'));
  await user.click(await screen.findByRole('button', { name: 'Try again' }));
  expect(await screen.findByLabelText(/^Total/)).toHaveValue('2.00');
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
  expect(await screen.findByLabelText(/^Total/)).toHaveValue('2.00');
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
  act(() => { window.location.hash = '#/trip/other'; });
  await screen.findByRole('heading', { name: 'City' });
  await choose(file('b'));
  expect(await screen.findByLabelText(/^Total/)).toHaveValue('2.00');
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
  expect(await screen.findByLabelText(/^Total/)).toHaveValue('2.00');
});
