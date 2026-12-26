import { useEffect, useRef, useState, type ReactNode } from 'react';
import { go, paths } from '../route';
import type { FailReason } from '../scan/queue';
import { cancelScan, dismissScan, isScanning, startScan, useScanSession } from '../scan/session';
import { Icon, Notice } from '../ui';

const REASONS: Record<FailReason, string> = {
  'not-image': "This browser can't open it as an image.",
  'photo-lost': "The receipt was added, but its photo couldn't be saved. Keep the original photo.",
  unavailable: "The receipt reader couldn't be downloaded. Check your connection.",
};

/** The scan buttons, and whatever the current scan has to say. */
export function AddReceipt({ tripId, onAdded, children }: { tripId: string; onAdded(): void; children: ReactNode }) {
  const scan = useScanSession(tripId);
  const [busyElsewhere, setBusyElsewhere] = useState(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const added = scan?.addedIds.length ?? 0;
  useEffect(() => { if (added) onAdded(); }, [added, onAdded]);

  async function add(files: File[]) {
    setBusyElsewhere(isScanning());
    const ids = await startScan(tripId, files);
    if (mounted.current && files.length === 1 && ids.length === 1) go(paths.receipt(tripId, ids[0]));
  }

  const picker = (label: string, icon: 'camera' | 'photo', extra: object) => (
    <label className={`file-button from-${icon}`}>
      <Icon name={icon} />{label}
      <input
        type="file" accept="image/*" className="sr-only" {...extra}
        onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ''; void add(files); }}
      />
    </label>
  );

  if (scan?.duplicate) {
    const { name, answer } = scan.duplicate;
    return (
      <div className="confirm" role="group" aria-label="Same image again">
        <p>{name} is already in this trip. Add it again?</p>
        <div className="two">
          <button type="button" onClick={() => answer(false)}>Skip it</button>
          <button type="button" onClick={() => answer(true)}>Add again</button>
        </div>
        {children}
      </div>
    );
  }
  if (scan?.running) {
    const { index = 0, count = 1, fraction = 0 } = scan.progress ?? {};
    return (
      <div className="scanning">
        <label htmlFor="scan">{fraction === 0 ? 'Getting ready to read' : 'Reading'} {count > 1 ? `receipt ${index + 1} of ${count}` : 'the receipt'}</label>
        <progress id="scan" max={1} value={fraction} />
        <button type="button" onClick={() => cancelScan()}>Stop reading</button>
        {children}
      </div>
    );
  }

  const unavailable = scan?.failed.filter((f) => f.reason === 'unavailable').map((f) => f.file) ?? [];
  return (
    <>
      {busyElsewhere && isScanning() && (
        <div className="notice" role="status">
          <p>Another trip's receipts are still being read.</p>
          <button type="button" onClick={() => { cancelScan(); setBusyElsewhere(false); }}>Stop reading</button>
        </div>
      )}
      {scan?.error && <Notice>{scan.error}</Notice>}
      {scan && scan.failed.length > 0 && (
        <div className="notice" role="status">
          {scan.failed.map((f, i) => <p key={i}>{f.file.name}: {REASONS[f.reason]}</p>)}
          <div className="two">
            {unavailable.length > 0 && <button type="button" onClick={() => void add(unavailable)}>Try again</button>}
            <button type="button" onClick={dismissScan}>Dismiss</button>
          </div>
        </div>
      )}
      <div className="two">
        {picker('Take photo', 'camera', { capture: 'environment' })}
        {picker('Choose from device', 'photo', { multiple: true })}
      </div>
      {children}
    </>
  );
}
