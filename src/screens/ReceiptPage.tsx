import { useEffect, useState } from 'react';
import { receiptProblems } from '../receipt';
import { paths } from '../route';
import { dropPhoto, photoUrl } from '../scan/photos';
import type { Person, Receipt, Trip } from '../types';
import { useTrip } from '../useTrip';
import { CheckItems } from './receipt/CheckItems';
import { TipAndPayer } from './receipt/TipAndPayer';
import { WhoHadWhat } from './receipt/WhoHadWhat';
import { NotFound } from './TripPage';

type Step = 'items' | 'people' | 'tip';

export interface StepProps {
  trip: Trip;
  receipt: Receipt;
  error: string | null;
  /** Saves a change and returns the receipt as saved, or null if it could not be saved. */
  update(fn: (r: Receipt) => Receipt): Promise<Receipt | null>;
}

function firstStep(r: Receipt): Step {
  const problems = receiptProblems(r);
  if (problems.length === 1 && problems[0] === 'unassigned') return 'people';
  if (problems.length === 1 && problems[0] === 'no-payer') return 'tip';
  return 'items';
}

export function ReceiptPage({ tripId, receiptId }: { tripId: string; receiptId: string }) {
  const { trip, change, error } = useTrip(tripId);
  const receipt = trip?.receipts.find((r) => r.id === receiptId);
  const [chosen, setStep] = useState<Step | null>(null);
  const loaded = Boolean(receipt);
  useEffect(() => { if (receipt) setStep((s) => s ?? firstStep(receipt)); }, [loaded]);
  const step = chosen ?? (receipt ? firstStep(receipt) : 'items');
  useEffect(() => { document.documentElement.scrollTop = 0; }, [step]);

  if (trip === undefined) return null;
  if (trip === null) return <NotFound error={error} />;
  if (!receipt) {
    return (
      <main className="page">
        <h1>Receipt not found</h1>
        <a className="button" href={paths.trip(trip.id)}>Back to {trip.name}</a>
      </main>
    );
  }

  /** Another tab may have removed someone since this screen was drawn. */
  const onTrip = (r: Receipt, people: Person[]): Receipt => {
    const here = (id: string) => people.some((p) => p.id === id);
    return { ...r, payerId: r.payerId && here(r.payerId) ? r.payerId : null, items: r.items.map((i) => ({ ...i, personIds: i.personIds.filter(here) })) };
  };
  const update: StepProps['update'] = async (fn) => {
    let result: Receipt | null = null;
    const ok = await change((t) => ({
      ...t,
      receipts: t.receipts.map((r) => (r.id === receiptId ? (result = onTrip(fn(r), t.people)) : r)),
    }));
    return ok ? result : null;
  };
  const props = { trip, receipt, update, error };

  if (step === 'people') return <WhoHadWhat {...props} onBack={() => setStep('items')} onNext={() => setStep('tip')} />;
  if (step === 'tip') return <TipAndPayer {...props} onBack={() => setStep('people')} />;
  return (
    <CheckItems
      {...props}
      photoUrl={photoUrl(receiptId) ?? undefined}
      onDelete={async () => {
        const ok = await change((t) => ({ ...t, receipts: t.receipts.filter((r) => r.id !== receiptId) }));
        if (ok) dropPhoto(receiptId);
        return ok;
      }}
      onConfirmed={() => { dropPhoto(receiptId); setStep('people'); }}
    />
  );
}
