import { useSyncExternalStore } from 'react';

export type Route =
  | { page: 'trips' }
  | { page: 'new' }
  | { page: 'trip'; tripId: string }
  | { page: 'receipt'; tripId: string; receiptId: string }
  | { page: 'settle'; tripId: string };

export const paths = {
  trips: '#/',
  newTrip: '#/new',
  trip: (id: string) => `#/trip/${encodeURIComponent(id)}`,
  receipt: (id: string, rid: string) => `#/trip/${encodeURIComponent(id)}/receipt/${encodeURIComponent(rid)}`,
  settle: (id: string) => `#/trip/${encodeURIComponent(id)}/settle`,
};

function decode(part: string | undefined): string {
  try {
    return decodeURIComponent(part ?? '');
  } catch {
    return '';
  }
}

export function parseRoute(hash: string): Route {
  const [first, id, second, rid] = hash.replace(/^#\/?/, '').split('/');
  if (first === 'new') return { page: 'new' };
  if (first === 'trip' && id) {
    const tripId = decode(id);
    if (second === 'settle') return { page: 'settle', tripId };
    if (second === 'receipt' && rid) return { page: 'receipt', tripId, receiptId: decode(rid) };
    return { page: 'trip', tripId };
  }
  return { page: 'trips' };
}

const subscribe = (notify: () => void) => {
  window.addEventListener('hashchange', notify);
  return () => window.removeEventListener('hashchange', notify);
};

export function useRoute(): Route {
  return parseRoute(useSyncExternalStore(subscribe, () => window.location.hash));
}

export function go(path: string) {
  window.location.hash = path;
}
