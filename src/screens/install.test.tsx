import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../App';
import { deleteTrip, listTrips, putTrip } from '../storage';
import { trip } from '../test-helpers';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1';
let standalone = false;

beforeEach(async () => {
  for (const t of await listTrips()) await deleteTrip(t.id);
  standalone = false;
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: standalone && q.includes('standalone') }));
  window.location.hash = '#/new';
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const agent = (ua: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);

test('on iPhone, explains the Home Screen before the first trip, and can be skipped', async () => {
  agent(IPHONE);
  render(<App />);
  const user = userEvent.setup();
  expect(await screen.findByText(/Add to Home Screen/)).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Not now' }));
  expect(screen.queryByText(/Add to Home Screen/)).toBeNull();
  await user.type(screen.getByLabelText('Trip name'), 'Beach');
  await user.type(screen.getByLabelText('Person 1'), 'Ali');
  await user.click(screen.getByRole('button', { name: 'Create trip' }));
  expect(await screen.findByRole('heading', { name: 'Beach' })).toBeVisible();
});

test('says nothing when already opened from the Home Screen, or once a trip exists', async () => {
  agent(IPHONE);
  standalone = true;
  const first = render(<App />);
  await screen.findByLabelText('Trip name');
  await act(async () => { await listTrips(); });
  expect(screen.queryByText(/Add to Home Screen/)).toBeNull();
  first.unmount();
  standalone = false;
  await putTrip(trip());
  render(<App />);
  await act(async () => { await listTrips(); });
  expect(screen.queryByText(/Add to Home Screen/)).toBeNull();
});

test('in Chrome, offers the install prompt when the browser allows it', async () => {
  render(<App />);
  await screen.findByLabelText('Trip name');
  const prompt = vi.fn().mockResolvedValue({ outcome: 'accepted' });
  await act(async () => { window.dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt })); });
  await userEvent.setup().click(await screen.findByRole('button', { name: 'Install app' }));
  expect(prompt).toHaveBeenCalled();
});

test('asks the browser to keep data after the first trip', async () => {
  const persist = vi.fn().mockResolvedValue(true);
  Object.defineProperty(navigator, 'storage', { value: { persist }, configurable: true });
  render(<App />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('Trip name'), 'Beach');
  await user.type(screen.getByLabelText('Person 1'), 'Ali');
  await user.click(screen.getByRole('button', { name: 'Create trip' }));
  await screen.findByRole('heading', { name: 'Beach' });
  expect(persist).toHaveBeenCalled();
});
