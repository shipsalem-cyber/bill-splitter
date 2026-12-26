import { useEffect, useState } from 'react';
import { isAppleMobile, isInstalled, useInstallPrompt } from '../install';
import { listTrips } from '../storage';

/** Shown before the first trip, because a Home Screen copy may not see trips made in the browser. */
export function InstallHint() {
  const [first, setFirst] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const install = useInstallPrompt();
  useEffect(() => { listTrips().then((t) => setFirst(t.length === 0), () => {}); }, []);

  const apple = isAppleMobile();
  if (!first || skipped || isInstalled() || (!apple && !install)) return null;
  return (
    <div className="confirm">
      <p>
        <strong>Keep your trips safe.</strong>{' '}
        {apple
          ? 'Your browser can clear trips you have not opened for a week. To avoid that, tap Share, then Add to Home Screen, and start your trip from there.'
          : 'Install the app so your browser is less likely to clear your trips.'}
      </p>
      <div className={install ? 'two' : undefined}>
        {install && <button type="button" onClick={install}>Install app</button>}
        <button type="button" onClick={() => setSkipped(true)}>Not now</button>
      </div>
    </div>
  );
}
