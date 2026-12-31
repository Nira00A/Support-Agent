import { useState } from 'react';

type Arrow = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';
const LESS: Record<Arrow, Arrow> = { ArrowLeft: 'ArrowRight', ArrowRight: 'ArrowLeft', ArrowUp: 'ArrowDown', ArrowDown: 'ArrowUp' };

/** A border between two parts of the window that can be dragged, or moved with the arrow keys. `show` draws every step, `onChange` is told the last one. */
export function Edge({ label, className, style, more, value, least, most, first, unit, step = 2, at, now, show, onChange }: {
  label: string; className: string; style?: React.CSSProperties; /** The key that makes it larger. */ more: Arrow; value: number; least: number; most: number; /** Where a double-click puts it. */ first: number; unit: string; step?: number;
  at: (el: HTMLElement, e: PointerEvent) => number; now?: (el: HTMLElement) => number; show: (el: HTMLElement, value: number) => void; onChange: (value: number) => void;
}) {
  const [held, setHeld] = useState(false);
  const within = (v: number) => Math.min(most, Math.max(least, v));
  // The whole window is listened to. Another window coming to the front takes the pointer from this element, and that must not end the drag halfway.
  const follow = (el: HTMLElement, pointer: number) => {
    let last = value;
    const step = (e: PointerEvent) => { if (e.pointerId !== pointer) return; if (!(e.buttons & 1)) return end(); last = within(at(el, e)); show(el, last); };
    const end = (e?: PointerEvent) => {
      if (e && e.pointerId !== pointer) return;
      removeEventListener('pointermove', step); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      setHeld(false);
      onChange(last);
    };
    addEventListener('pointermove', step); addEventListener('pointerup', end); addEventListener('pointercancel', end);
    setHeld(true);
  };
  const upright = more === 'ArrowLeft' || more === 'ArrowRight';
  return (
    <div className={`edge ${upright ? 'upright' : ''} ${className} ${held ? 'held' : ''}`} style={style} role="separator" aria-orientation={upright ? 'vertical' : 'horizontal'} aria-label={label} tabIndex={0} title="Drag to change the size. Double-click for the first size."
      aria-valuenow={Math.round(value)} aria-valuemin={least} aria-valuemax={most} aria-valuetext={`${Math.round(value)}${unit}`}
      onPointerDown={(e) => { if (e.button !== 0) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); follow(e.currentTarget, e.pointerId); }}
      onDoubleClick={() => onChange(first)}
      onKeyDown={(e) => {
        const from = now?.(e.currentTarget) ?? value;
        const to = e.key === more ? from + step : e.key === LESS[more] ? from - step : e.key === 'Home' ? least : e.key === 'End' ? most : undefined;
        if (to !== undefined) { e.preventDefault(); onChange(within(to)); }
      }} />
  );
}
