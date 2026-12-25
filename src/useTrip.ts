import { useCallback, useEffect, useState } from 'react';
import { getTrip, updateTrip } from './storage';
import type { Trip } from './types';

export interface TripState {
  /** undefined while loading, null when it does not exist */
  trip: Trip | null | undefined;
  /** Resolves to false when the change could not be saved; `error` then says why. */
  change(fn: (t: Trip) => Trip): Promise<boolean>;
  reload(): Promise<void>;
  error: string | null;
}

export function useTrip(id: string): TripState {
  const [trip, setTrip] = useState<Trip | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setTrip(await getTrip(id));
    } catch {
      setTrip((t) => t ?? null);
      setError("This browser can't open saved trips. Private browsing may be blocking it.");
    }
  }, [id]);

  useEffect(() => {
    setTrip(undefined);
    void reload();
    const onVisible = () => { if (document.visibilityState === 'visible') void reload(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [reload]);

  const change = useCallback(async (fn: (t: Trip) => Trip) => {
    try {
      setTrip(await updateTrip(id, fn));
      setError(null);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    }
  }, [id]);

  return { trip, change, reload, error };
}
