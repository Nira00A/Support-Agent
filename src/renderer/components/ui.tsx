import { useEffect, useRef, type ReactNode } from 'react';
import { dismiss, useToasts } from '../lib.ts';

export function Dialog({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className={wide ? 'dialog wide' : 'dialog'} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <header><h2>{title}</h2><button type="button" className="quiet" onClick={onClose} aria-label="Close">Esc</button></header>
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
      {useToasts().map((t) => <div key={t.id} className={`toast ${t.tone}`}><span>{t.text}</span><button type="button" className="quiet" onClick={() => dismiss(t.id)} aria-label="Dismiss">x</button></div>)}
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
