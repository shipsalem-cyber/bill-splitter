import { useState, type FormEvent } from 'react';
import { CURRENCIES } from '../currencies';
import { go, paths } from '../route';
import { askToKeepData, createTrip } from '../storage';
import { InstallHint } from './InstallHint';
import { Icon, Page, TextField } from '../ui';

export function NewTrip() {
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [people, setPeople] = useState(['', '']);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      const trip = await createTrip({ name, currency, people: people.filter((p) => p.trim()) });
      void askToKeepData();
      go(paths.trip(trip.id));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <Page narrow title="New trip" back={{ href: paths.trips, label: 'Back to trips' }}>
      <InstallHint />
      <form onSubmit={submit}>
        <TextField label="Trip name" value={name} onChange={setName} placeholder="Beach weekend" />
        <div className="field">
          <label htmlFor="currency">Currency</label>
          <select id="currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        <h2>People</h2>
        {people.map((p, i) => (
          <TextField key={i} label={`Person ${i + 1}`} hideLabel placeholder={`Person ${i + 1}`} value={p} onChange={(v) => setPeople((all) => all.map((x, k) => (k === i ? v : x)))} />
        ))}
        <button type="button" onClick={() => setPeople((all) => [...all, ''])}><Icon name="plus" />Add person</button>
        <footer>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary">Create trip</button>
        </footer>
      </form>
    </Page>
  );
}
