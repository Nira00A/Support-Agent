import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import type { Input } from '../../shared/api.ts';
import { addDays, formatDay, localDay } from '../../shared/dates.ts';
import { AGAIN_CHOICES, AGAIN_DAYS } from '../../shared/scoring.ts';
import { AGAIN_KINDS, type AgainKind, type Level } from '../../shared/types.ts';
import { DIFFICULTY, dismiss, goBack, toast, useAction, useCall, useToasts } from '../lib.ts';
import { usePane } from '../panes.ts';
import { Icon, type IconName } from './marks.tsx';

export function Dialog({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    // Opening a dialog moves the cursor to its first button, so it goes back to the field React chose.
    const field = dialog.contains(document.activeElement) ? document.activeElement as HTMLElement : dialog.querySelector<HTMLElement>('input, textarea, select');
    dialog.showModal();
    field?.focus();
  }, []);
  return (
    <dialog ref={ref} className={wide ? 'dialog wide' : 'dialog'} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <header><h2>{title}</h2><button type="button" className="icon-button" onClick={onClose} aria-label="Close"><Icon name="close" /></button></header>
      {children}
    </dialog>
  );
}

export function Confirm({ title, text, action, onConfirm, onClose }: { title: string; text: string; action: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <Dialog title={title} onClose={onClose}>
      <p>{text}</p>
      <div className="actions"><button type="button" className="danger" onClick={() => { onConfirm(); onClose(); }}>{action}</button><button type="button" onClick={onClose}>Cancel</button></div>
    </Dialog>
  );
}

export function Toasts() {
  return (
    <div className="toasts" role="status" aria-live="polite">
      {useToasts().map((t) => <div key={t.id} className={`toast ${t.tone}`}><span>{t.text}</span><button type="button" className="quiet" onClick={() => dismiss(t.id)} aria-label="Dismiss"><Icon name="close" size={14} /></button></div>)}
    </div>
  );
}

/** Plain text in which `backticks` mark code. */
export function Inline({ text }: { text: string }) {
  return text.split(/`([^`]+)`/).map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part));
}

export function Empty({ children }: { children: ReactNode }) { return <p className="empty">{children}</p>; }

export function Choice<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  return (
    <div className="choice" role="radiogroup" aria-label={label}>
      {options.map((o) => <button key={o.value} type="button" role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  );
}

export function Star({ on }: { on: boolean }) {
  return <svg className={on ? 'star on' : 'star'} viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><path d="M10 1.6l2.5 5.3 5.8.8-4.2 4.1 1 5.8L10 14.8l-5.1 2.8 1-5.8L1.7 7.7l5.8-.8z" /></svg>;
}

/** Three stars for notes, quiz and questions, or two when the lesson has no quiz. */
export function Stars({ stars }: { stars: { notes: boolean; quiz: boolean | null; questions: number } }) {
  const list: [string, boolean][] = [['notes', stars.notes], ...(stars.quiz === null ? [] : [['quiz', stars.quiz] as [string, boolean]]), ['questions', stars.questions >= 3]];
  const earned = list.filter(([, on]) => on).length;
  return <span className="stars" role="img" aria-label={`${earned} of ${list.length} stars`}>{list.map(([name, on]) => <Star key={name} on={on} />)}</span>;
}

/** The top of every page. Only pages below a main one pass `back`. */
export function PageHead({ title, back, detail, children }: { title: ReactNode; back?: string; detail?: ReactNode; children?: ReactNode }) {
  const { name } = usePane();
  useEffect(() => { if (typeof title === 'string') name(title); }, [title, name]);
  return (
    <header className="page-head">
      {back !== undefined && <button type="button" className="back" aria-label="Back" title="Back (Alt+Left)" onClick={() => goBack(back)}><Icon name="left" /></button>}
      <div><h1>{title}</h1>{detail && <p>{detail}</p>}</div>
      {children && <div className="end">{children}</div>}
    </header>
  );
}

/** The line under the chosen tab, which slides to the next one. */
export function useInk(key: string) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const holder = ref.current;
    if (!holder) return;
    const place = () => {
      const on = holder.querySelector<HTMLElement>('[data-on="true"]');
      holder.style.setProperty('--ink-left', `${on ? on.offsetLeft + (on.offsetParent === holder ? 0 : (on.offsetParent as HTMLElement).offsetLeft) : 0}px`);
      holder.style.setProperty('--ink-width', `${on?.offsetWidth ?? 0}px`);
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(holder);
    for (const child of holder.children) observer.observe(child);
    return () => observer.disconnect();
  }, [key]);
  return ref;
}

export function Tabs<T extends string>({ label, value, tabs, onChange, panel }: { label: string; value: T; tabs: readonly { id: T; label: ReactNode; icon?: IconName }[]; onChange: (id: T) => void; panel?: string }) {
  const ref = useInk(value + tabs.length);
  const move = (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    const next = tabs[(tabs.findIndex((t) => t.id === value) + step + tabs.length) % tabs.length]!;
    onChange(next.id);
    ref.current?.querySelector<HTMLElement>(`[data-tab="${next.id}"]`)?.focus();
  };
  return (
    <div ref={ref as React.RefObject<HTMLDivElement | null>} className="tabs" role="tablist" aria-label={label} onKeyDown={move}>
      {tabs.map((t) => <button key={t.id} type="button" role="tab" data-tab={t.id} data-on={t.id === value} aria-selected={t.id === value} tabIndex={t.id === value ? 0 : -1} aria-controls={panel} onClick={() => onChange(t.id)}>{t.icon && <Icon name={t.icon} />}{t.label}</button>)}
      <span className="ink" aria-hidden="true" />
    </div>
  );
}

export const Pill = ({ level }: { level: Level | 'easy' | 'medium' | 'hard' }) => { const d = typeof level === 'number' ? DIFFICULTY[level] : level; return <span className={`pill ${d}`}>{d[0]!.toUpperCase() + d.slice(1)}</span>; };

/** A thin line that fills once when it appears. */
export const Meter = ({ value, color, label }: { value: number; color?: string; label?: string }) => (
  <span className="meter" role="progressbar" aria-label={label ?? 'Progress'} aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ transform: `scaleX(${Math.max(0, Math.min(1, value))})`, ...(color ? { background: `var(--${color})` } : {}) }} /></span>
);

/** Things to practise come back a few days after they are starred. Articles and hackathons are only kept. */
export function StarButton({ kind, id, quiet = false }: { kind: Input<'stars.list'>; id: string; quiet?: boolean }) {
  const { data } = useCall('stars.list', kind);
  const again = (AGAIN_KINDS as readonly string[]).includes(kind);
  const set = useAction('stars.set');
  const on = data?.includes(id) ?? false;
  const back = (days: number) => toast(`Starred. It comes back on ${formatDay(addDays(localDay(), days), { weekday: 'long', day: 'numeric', month: 'long' })}.`);
  return (
    <>
      <button type="button" className={`${quiet ? 'icon-button' : ''} star-button ${on ? 'on' : ''}`} aria-pressed={on} aria-label={quiet ? 'Star' : undefined} title={on ? 'Remove the star' : again ? `Star it to do it again in ${AGAIN_DAYS} days` : 'Star'}
        onClick={() => set.mutate({ kind, ref: id, on: !on }, { onSuccess: () => { if (!on && again) back(AGAIN_DAYS); } })}><Icon name="star" />{!quiet && (on ? 'Starred' : 'Star')}</button>
      {on && again && !quiet && <AgainSelect kind={kind as AgainKind} id={id} onSet={back} />}
    </>
  );
}

/** When a starred thing comes back, and a way to change that. */
export function AgainSelect({ kind, id, onSet }: { kind: AgainKind; id: string; onSet?: (days: number) => void }) {
  const { data: stack } = useCall('stars.stack');
  const set = useAction('stars.set');
  const item = stack?.find((i) => i.kind === kind && i.ref === id);
  if (!item) return null;
  return (
    <select aria-label="Do it again" value="" onChange={(e) => { const days = Number(e.target.value); set.mutate({ kind, ref: id, on: true, days }, { onSuccess: () => onSet?.(days) }); }}>
      <option value="">{item.due === null ? 'Any time' : item.due <= localDay() ? 'Due today' : `Again on ${formatDay(item.due, { day: 'numeric', month: 'short' })}`}</option>
      {AGAIN_CHOICES.map((days) => <option key={days} value={days}>In {days} days</option>)}
    </select>
  );
}

export function Switch({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange: (on: boolean) => void }) {
  return <label className="switch"><span><b>{label}</b>{hint && <small>{hint}</small>}</span><input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} /></label>;
}
