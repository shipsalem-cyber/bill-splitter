import { useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { formatMoney, parseMoney } from './money';
import type { Cents } from './types';

const ICONS = {
  back: 'M15 5l-7 7 7 7',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 100 7 3.5 3.5 0 000-7z',
  photo: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 8.5h.01',
  edit: 'M4 20l1-4L16 5l3 3L8 19z',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  share: 'M12 15V4M8 8l4-4 4 4M5 13v7h14v-7',
};

export function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]} /></svg>
  );
}

/** On phones everything is one column. On wider screens, `.columns` puts its `.column` children side by side. */
export function Page({ title, subtitle, back, narrow, children }: {
  title: string;
  subtitle?: ReactNode;
  back?: { href: string; label: string };
  /** For screens that are a single short form, which would look stretched on a laptop */
  narrow?: boolean;
  children: ReactNode;
}) {
  return (
    <main className={narrow ? 'page narrow' : 'page'}>
      <header>
        {back && <a className="back" href={back.href} aria-label={back.label}><Icon name="back" /></a>}
        <h1>{title}</h1>
      </header>
      {subtitle && <p className="muted subtitle">{subtitle}</p>}
      {children}
    </main>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return <p className="notice">{children}</p>;
}

/** Keeps the text the user is typing, and picks up outside changes when they are not typing. */
function useDraft(value: string) {
  const [draft, setDraft] = useState(value);
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setDraft(value); }, [value]);
  return { draft, setDraft, focused };
}

type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { label: string; hideLabel?: boolean };

export function TextField({ label, hideLabel, value, onChange, ...rest }: FieldProps & { value: string; onChange(v: string): void }) {
  const id = useId();
  const { draft, setDraft, focused } = useDraft(value);
  return (
    <div className="field">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : undefined}>{label}</label>
      <input
        id={id} type="text" autoComplete="off" {...rest} value={draft}
        onFocus={() => { focused.current = true; }}
        onBlur={() => { focused.current = false; }}
        onChange={(e) => { setDraft(e.target.value); onChange(e.target.value); }}
      />
    </div>
  );
}

/** An amount. Text that is not a clear price shows an error and is passed on as "no price". */
export function MoneyField({ label, hideLabel, cents, onChange, ...rest }: FieldProps & { cents: Cents | null; onChange(c: Cents | null, valid: boolean): void }) {
  const id = useId();
  const text = cents === null ? '' : formatMoney(cents);
  const { draft, setDraft, focused } = useDraft(text);
  const parsed = parseMoney(draft);
  const invalid = draft.trim() !== '' && (parsed === null || parsed < 0);
  return (
    <div className="field money">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : undefined}>{label}</label>
      <input
        id={id} type="text" inputMode="decimal" autoComplete="off" {...rest} value={draft}
        aria-invalid={invalid} aria-describedby={invalid ? `${id}-error` : undefined}
        onFocus={() => { focused.current = true; }}
        onBlur={() => { focused.current = false; if (!invalid) setDraft(text); }}
        onChange={(e) => {
          setDraft(e.target.value);
          const c = parseMoney(e.target.value);
          const ok = c !== null && c >= 0;
          onChange(ok ? c : null, ok || e.target.value.trim() === '');
        }}
      />
      {invalid && <p className="error" id={`${id}-error`}>Enter a price like 3.50</p>}
    </div>
  );
}

/** A destructive action that asks once, in place. */
export function ConfirmButton({ label, question, onConfirm }: { label: string; question: string; onConfirm(): void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button type="button" className="danger" onClick={() => setAsking(true)}>{label}</button>;
  return <ConfirmDelete question={question} onCancel={() => setAsking(false)} onConfirm={onConfirm} />;
}

export function ConfirmDelete({ question, onCancel, onConfirm }: { question: string; onCancel(): void; onConfirm(): void }) {
  return (
    <div role="group" aria-label={question} className="confirm">
      <p>{question}</p>
      <div className="two">
        <button type="button" autoFocus onClick={onCancel}>Cancel</button>
        <button type="button" className="danger" onClick={onConfirm}>Delete</button>
      </div>
    </div>
  );
}

export function Chip({ pressed, onClick, children, ...rest }: { pressed: boolean; onClick(): void; children: ReactNode; 'aria-label'?: string }) {
  return <button type="button" className="chip" aria-pressed={pressed} onClick={onClick} {...rest}>{children}</button>;
}

export function formatDate(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? date : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(d);
}

/** Today on the user's own calendar, as YYYY-MM-DD. */
export function today(): string {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}
