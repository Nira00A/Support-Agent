import { useRef, useState } from 'react';
import { addDays, daysBetween, formatDay, localDay, weekday, type Day } from '../../shared/dates.ts';
import type { CalendarItem, OwnEvent } from '../../shared/types.ts';
import { Icon } from '../components/marks.tsx';
import { Choice, Dialog, PageHead } from '../components/ui.tsx';
import { go, plural, useAction, useCall, useKept } from '../lib.ts';

const COLORS = ['blue', 'green', 'orange', 'red', 'violet', 'grey'] as const;
type Color = (typeof COLORS)[number];
const KINDS = { event: 'Event', hackathon: 'Hackathon', interview: 'Interview', step: 'Job step', stage: 'Roadmap stage', course: 'Course', company: 'Company interview', 'take-home': 'Take-home' } as const;
type Draft = Omit<OwnEvent, 'id'> & { id?: number };
interface Bar { item: CalendarItem; from: number; to: number; lane: number; order: number }

/** Gives each bar in a week the first row that is free, keeping a bar's row steady from week to week where it can. */
function lanes(items: readonly CalendarItem[], week: Day, order: Map<string, number>): Bar[] {
  const end = addDays(week, 6);
  const busy: number[] = [];
  return items.filter((i) => i.start <= end && i.end >= week).map((item) => {
    const from = Math.max(0, daysBetween(week, item.start));
    const to = Math.min(6, daysBetween(week, item.end));
    let lane = busy.findIndex((until) => until < from);
    if (lane < 0) lane = busy.length;
    busy[lane] = to;
    return { item, from, to, lane, order: order.get(item.id)! };
  });
}

export function Calendar() {
  const today = localDay();
  const [offset, setOffset] = useKept('calendar-month', 0);
  const [way, setWay] = useState(1);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [drag, setDrag] = useState<{ item: CalendarItem; grabbed: number; over: Day | null } | null>(null);
  // What is being dragged, known at once. The state above only draws it, and may come a moment later.
  const held = useRef<{ item: CalendarItem; grabbed: number } | null>(null);
  const letGo = () => { held.current = null; setDrag(null); };
  const [y, m] = today.split('-').map(Number) as [number, number];
  const first = localDay(new Date(y, m - 1 + offset, 1));
  const last = localDay(new Date(y, m + offset, 0));
  const start = addDays(first, -weekday(first));
  const weeks = Array.from({ length: Math.ceil((daysBetween(start, last) + 1) / 7) }, (_, i) => addDays(start, i * 7));
  const { data: items } = useCall('calendar.items', { from: start, to: addDays(start, weeks.length * 7 - 1) });
  const { data: events } = useCall('calendar.events');
  const move = useAction('calendar.move');
  const turn = (by: number) => { setWay(by); setOffset(offset + by); };
  const blank = (day: Day): Draft => ({ title: '', startsOn: day, endsOn: day, progress: 0, color: 'blue', details: '' });
  const open = (item: CalendarItem) => {
    if (item.kind !== 'event') return go(item.route);
    const own = events?.find((e) => `event:${e.id}` === item.id);
    if (own) setEditing(own);
  };
  const drop = (day: Day) => { if (held.current) move.mutate({ id: held.current.item.id, start: addDays(day, -held.current.grabbed) }); letGo(); };
  const order = new Map((items ?? []).map((item, i) => [item.id, i]));
  const landing = drag?.over ? { from: addDays(drag.over, -drag.grabbed), to: addDays(drag.over, daysBetween(drag.item.start, drag.item.end) - drag.grabbed) } : null;

  return (
    <div className="page">
      <PageHead title="Calendar" detail="The line under each bar is how much of it you have finished.">
        <div className="month-turn"><button type="button" className="icon-button" aria-label="Previous month" onClick={() => turn(-1)}><Icon name="left" /></button><b aria-live="polite">{formatDay(first, { month: 'long', year: 'numeric' })}</b><button type="button" className="icon-button" aria-label="Next month" onClick={() => turn(1)}><Icon name="right" /></button></div>
        {offset !== 0 && <button type="button" onClick={() => { setWay(offset > 0 ? -1 : 1); setOffset(0); }}>This month</button>}
        <button type="button" className="primary" onClick={() => setEditing(blank(today))}>Add event</button>
      </PageHead>
      <div className="calendar">
        <div className="week-days" aria-hidden="true">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <span key={d}>{d}</span>)}</div>
        {items && (
          <div key={first} className="month-page" style={{ '--way': way } as React.CSSProperties}>
            {weeks.map((week, row) => {
              const bars = lanes(items, week, order);
              return (
                <div key={week} className="week" role="group" aria-label={`Week of ${formatDay(week, { day: 'numeric', month: 'long' })}`} style={{ gridTemplateRows: `34px repeat(${Math.max(2, ...bars.map((b) => b.lane + 1))}, 32px) 10px` }}>
                  {Array.from({ length: 7 }, (_, i) => addDays(week, i)).map((day, i) => (
                    <button key={day} type="button" className={`day ${day === today ? 'today' : ''} ${day < first || day > last ? 'other' : ''} ${landing && day >= landing.from && day <= landing.to ? 'landing' : ''}`} style={{ gridColumn: i + 1 }} aria-label={`Add an event on ${formatDay(day, { day: 'numeric', month: 'long' })}`} aria-current={day === today ? 'date' : undefined}
                      onClick={() => setEditing(blank(day))} onDragOver={(e) => { if (held.current) { e.preventDefault(); if (drag?.over !== day) setDrag({ ...held.current, over: day }); } }} onDrop={(e) => { e.preventDefault(); drop(day); }}><b>{Number(day.slice(8))}</b></button>
                  ))}
                  {bars.map(({ item, from, to, lane, order: n }) => {
                    const length = to - from + 1;
                    return (
                      <button key={item.id} type="button" draggable={item.movable} className={`bar ${item.color} ${item.start < week ? 'before' : ''} ${item.end > addDays(week, 6) ? 'after' : ''} ${drag ? 'moving' : ''}`} style={{ gridColumn: `${from + 1} / ${to + 2}`, gridRow: lane + 2, '--n': Math.min(n, 8) + row } as React.CSSProperties}
                        title={`${KINDS[item.kind]}: ${item.title}\n${formatDay(item.start)}${item.end === item.start ? '' : ` to ${formatDay(item.end)}`}${item.progress === null ? '' : `, ${Math.round(item.progress * 100)}% done`}${item.movable ? '\nDrag to move' : ''}`}
                        onClick={() => open(item)} onDragStart={(e) => {
                          const box = e.currentTarget.getBoundingClientRect();
                          const inBar = Math.min(length - 1, Math.floor(((e.clientX - box.left) / box.width) * length));
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', item.title);
                          const grabbed = daysBetween(item.start, addDays(week, from + inBar));
                          held.current = { item, grabbed };
                          // Chromium cancels a drag if the page changes in the same moment.
                          setTimeout(() => { if (held.current) setDrag((now) => now ?? { item, grabbed, over: null }); });
                        }} onDragEnd={letGo}>
                        <span>{item.title}</span>{item.progress !== null && <i style={{ transform: `scaleX(${item.progress})` }} />}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}
      </div>
      <p className="legend">{(['hackathon', 'interview', 'stage', 'course', 'event'] as const).map((k) => <span key={k} className={{ hackathon: 'blue', interview: 'orange', stage: 'green', course: 'red', event: 'grey' }[k]}><i />{k === 'interview' ? 'Interviews and job steps' : plural(2, KINDS[k]).slice(2)}</span>)}</p>
      {editing && <EventEditor value={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function EventEditor({ value, onClose }: { value: Draft; onClose: () => void }) {
  const [e, setE] = useState(value);
  const save = useAction('calendar.save', onClose);
  const remove = useAction('calendar.remove', onClose);
  const set = (changes: Partial<Draft>) => setE({ ...e, ...changes });
  return (
    <Dialog title={value.id ? 'Edit event' : 'New event'} onClose={onClose}>
      <form className="fields" onSubmit={(x) => { x.preventDefault(); save.mutate({ ...e, color: e.color as Color }); }}>
        <label>Name<input autoFocus required value={e.title} onChange={(x) => set({ title: x.target.value })} /></label>
        <div className="pair"><label>From<input type="date" required value={e.startsOn} onChange={(x) => set({ startsOn: x.target.value, endsOn: x.target.value > e.endsOn ? x.target.value : e.endsOn })} /></label><label>To<input type="date" required min={e.startsOn} value={e.endsOn} onChange={(x) => set({ endsOn: x.target.value })} /></label></div>
        <label>{e.progress}% done<input type="range" min={0} max={100} step={5} value={e.progress} onChange={(x) => set({ progress: Number(x.target.value) })} /></label>
        <div><span className="label">Colour</span><Choice label="Colour" value={e.color as Color} options={COLORS.map((c) => ({ value: c, label: c[0]!.toUpperCase() + c.slice(1) }))} onChange={(color) => set({ color })} /></div>
        <label>Details<textarea value={e.details} onChange={(x) => set({ details: x.target.value })} /></label>
        <div className="actions"><button type="submit" className="primary">Save event</button>{value.id !== undefined && <button type="button" className="quiet push" onClick={() => remove.mutate(value.id!)}>Delete</button>}</div>
      </form>
    </Dialog>
  );
}
