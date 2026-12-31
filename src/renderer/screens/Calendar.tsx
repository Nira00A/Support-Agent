import { useLayoutEffect, useRef, useState } from 'react';
import { addDays, daysBetween, formatDay, localDay, weekday, type Day } from '../../shared/dates.ts';
import type { CalendarItem, OwnEvent } from '../../shared/types.ts';
import { Icon } from '../components/marks.tsx';
import { Choice, Dialog, Empty, PageHead } from '../components/ui.tsx';
import { go, plural, useAction, useCall, useKept } from '../lib.ts';

const COLORS = ['blue', 'green', 'orange', 'red', 'violet', 'grey'] as const;
type Color = (typeof COLORS)[number];
type Draft = Omit<OwnEvent, 'id'> & { id?: number };
/** Each kind of thing keeps to its own rows, so a hackathon is never drawn across a roadmap stage. */
const GROUPS = [
  { id: 'jobs', title: 'Interviews and job steps', color: 'orange', kinds: ['interview', 'step', 'company', 'take-home'] },
  { id: 'hackathons', title: 'Hackathons', color: 'blue', kinds: ['hackathon'] },
  { id: 'path', title: 'Your path', color: 'green', kinds: ['stage'] },
  { id: 'courses', title: 'Courses', color: 'red', kinds: ['course'] },
  { id: 'own', title: 'My events', color: 'grey', kinds: ['event'] },
] as const satisfies readonly { id: string; title: string; color: Color; kinds: readonly CalendarItem['kind'][] }[];
type Group = (typeof GROUPS)[number];
const groupOf = (item: CalendarItem): Group => GROUPS.find((g) => (g.kinds as readonly string[]).includes(item.kind))!;
/** The colour of its group, except for the owner's events, which have the colour they were given. */
const colorOf = (item: CalendarItem) => (item.kind === 'event' ? item.color : groupOf(item).color);

const short = (day: Day) => formatDay(day, { day: 'numeric', month: 'short' });
const dates = (i: { start: Day; end: Day }) => (i.start === i.end ? short(i.start) : `${short(i.start)} to ${short(i.end)}`);
const done = (i: CalendarItem) => (i.progress === null ? '' : `, ${Math.round(i.progress * 100)}% done`);

export function Calendar() {
  const today = localDay();
  const [view, setView] = useKept<'timeline' | 'month'>('calendar-view', 'timeline');
  const [page, setPage] = useKept('calendar-page', 0);
  const [hidden, setHidden] = useKept<string[]>('calendar-hidden', []);
  const [way, setWay] = useState(1);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [showing, setShowing] = useState<Day | null>(null);
  const { data: events } = useCall('calendar.events');
  const [y, m] = today.split('-').map(Number) as [number, number];
  const first = localDay(new Date(y, m - 1 + page, 1));
  // The timeline starts a few days back, so what is running now is seen from near its start.
  const range = view === 'month'
    ? { from: addDays(first, -weekday(first)), days: Math.ceil((weekday(first) + daysBetween(first, localDay(new Date(y, m + page, 1)))) / 7) * 7 }
    : { from: addDays(today, page * 28 - 3), days: 35 };
  const to = addDays(range.from, range.days - 1);
  const { data: items } = useCall('calendar.items', { from: range.from, to });
  const turn = (by: number) => { setWay(by); setPage(page + by); };
  const add = (day: Day) => { setShowing(null); setEditing({ title: '', startsOn: day, endsOn: day, progress: 0, color: 'blue', details: '' }); };
  const open = (item: CalendarItem) => {
    if (item.kind !== 'event') return go(item.route);
    const own = events?.find((e) => `event:${e.id}` === item.id);
    if (own) { setShowing(null); setEditing(own); }
  };
  const shown = (items ?? []).filter((i) => !hidden.includes(groupOf(i).id));

  return (
    <div className="page calendar-page">
      <PageHead title="Calendar">
        <button type="button" className="primary" onClick={() => add(today)}>Add event</button>
      </PageHead>
      <div className="calendar-tools">
        <div className="month-turn">
          <button type="button" className="icon-button" aria-label={view === 'month' ? 'Previous month' : 'Earlier'} onClick={() => turn(-1)}><Icon name="left" /></button>
          <button type="button" className="icon-button" aria-label={view === 'month' ? 'Next month' : 'Later'} onClick={() => turn(1)}><Icon name="right" /></button>
          <b aria-live="polite">{view === 'month' ? formatDay(first, { month: 'long', year: 'numeric' }) : `${short(range.from)} to ${formatDay(to, { day: 'numeric', month: 'short', year: 'numeric' })}`}</b>
          {page !== 0 && <button type="button" onClick={() => { setWay(page > 0 ? -1 : 1); setPage(0); }}>Today</button>}
        </div>
        <Choice label="View" value={view} options={[{ value: 'timeline', label: 'Timeline' }, { value: 'month', label: 'Month' }]} onChange={(v) => { setView(v); setPage(0); }} />
      </div>
      <div className="chips" role="group" aria-label="Show">{GROUPS.map((g) => <button key={g.id} type="button" className="chip" aria-pressed={!hidden.includes(g.id)} onClick={() => setHidden(hidden.includes(g.id) ? hidden.filter((h) => h !== g.id) : [...hidden, g.id])}><i className={`bead ${g.color}`} />{g.title}</button>)}</div>
      {items && (view === 'month'
        ? <Month key={first} from={range.from} weeks={range.days / 7} month={first} today={today} way={way} items={shown} onDay={setShowing} />
        : <Timeline key={range.from} from={range.from} days={range.days} today={today} way={way} items={shown} onOpen={open} onAdd={add} />)}
      {showing && <DayPlan day={showing} items={shown.filter((i) => i.start <= showing && i.end >= showing)} onOpen={open} onAdd={() => add(showing)} onClose={() => setShowing(null)} />}
      {editing && <EventEditor value={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

// ---------- One row for each thing ----------

function Timeline({ from, days, today, way, items, onOpen, onAdd }: { from: Day; days: number; today: Day; way: number; items: CalendarItem[]; onOpen: (item: CalendarItem) => void; onAdd: (day: Day) => void }) {
  const list = Array.from({ length: days }, (_, i) => addDays(from, i));
  const holder = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(true);
  useLayoutEffect(() => {
    const el = holder.current!;
    const observer = new ResizeObserver(() => setWide(el.clientWidth > 900));
    observer.observe(el);
    setWide(el.clientWidth > 900);
    return () => observer.disconnect();
  }, []);
  const groups = GROUPS.map((g) => ({ ...g, items: items.filter((i) => groupOf(i).id === g.id) })).filter((g) => g.items.length > 0);
  const months = list.filter((d, i) => i === 0 || d.endsWith('-01'));
  const line = { left: `calc((100% / ${days}) * ${daysBetween(from, today) + 0.5})` };
  const now = today >= from && today <= list.at(-1)!;
  return (
    <div ref={holder} className="timeline" style={{ '--days': days, '--way': way } as React.CSSProperties}>
      <div className="time-head">
        <span />
        <div className="time-days">
          {months.map((d, i) => <b key={d} style={{ gridColumn: `${daysBetween(from, d) + 1} / ${months[i + 1] ? daysBetween(from, months[i + 1]!) + 1 : days + 1}` }}>{(months[i + 1] ? daysBetween(d, months[i + 1]!) : daysBetween(d, list.at(-1)!) + 1) > (wide ? 3 : 7) && formatDay(d, { month: 'long' })}</b>)}
          {list.map((d, i) => <button key={d} type="button" style={{ gridColumn: i + 1 }} className={`${d === today ? 'today' : ''} ${weekday(d) % 6 === 0 ? 'weekend' : ''}`} aria-label={`Add an event on ${formatDay(d, { day: 'numeric', month: 'long' })}`} aria-current={d === today ? 'date' : undefined} title="Add an event" onClick={() => onAdd(d)}>{wide || d === today || weekday(d) === 1 ? Number(d.slice(8)) : ''}</button>)}
        </div>
      </div>
      {groups.length === 0 && <Empty>Nothing is planned in these weeks. Hackathons you join, courses with dates, interviews and your own events appear here.</Empty>}
      {groups.map((g) => (
        <section key={g.id} aria-label={g.title}>
          <h2><i className={`bead ${g.color}`} />{g.title}</h2>
          {g.items.map((item) => <Row key={item.id} item={item} from={from} days={days} onOpen={() => onOpen(item)}>{now && <i className="time-now" style={line} />}</Row>)}
        </section>
      ))}
    </div>
  );
}

function Row({ item, from, days, onOpen, children }: { item: CalendarItem; from: Day; days: number; onOpen: () => void; children: React.ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const move = useAction('calendar.move');
  const [shift, setShift] = useState(0);
  const grab = useRef<{ x: number; by: number } | null>(null);
  // The bar stays where it was dropped until the new dates have arrived.
  const [placed, setPlaced] = useState(item.start);
  if (placed !== item.start) { setPlaced(item.start); setShift(0); }

  const at = { start: addDays(item.start, shift), end: addDays(item.end, shift) };
  const last = addDays(from, days - 1);
  const before = at.start < from;
  const after = at.end > last;
  const left = before ? 0 : Math.min(days, daysBetween(from, at.start));
  const right = after ? days : Math.max(0, daysBetween(from, at.end) + 1);
  const drop = () => {
    const by = grab.current?.by ?? 0;
    grab.current = null;
    if (by !== 0) move.mutate({ id: item.id, start: addDays(item.start, by) }, { onError: () => setShift(0) });
  };
  return (
    <div className="time-row">
      <button type="button" className="time-name" onClick={onOpen} title={item.title}><b>{item.title}</b><small>{dates(at)}{done(item)}</small></button>
      <div ref={track} className="time-track">
        {children}
        {right > left && (
          <div role="img" aria-label={`${item.title}: ${dates(at)}${done(item)}`} title={`${item.title}\n${dates(at)}${done(item)}${item.movable ? '\nDrag to move' : ''}`} data-item={item.id}
            className={`time-bar ${colorOf(item)} ${before ? 'cut-start' : ''} ${after ? 'cut-end' : ''} ${item.movable ? 'movable' : ''} ${shift ? 'moving' : ''}`} style={{ left: `${(left / days) * 100}%`, width: `${((right - left) / days) * 100}%` }}
            onPointerDown={(e) => { if (!item.movable || e.button !== 0) return; e.currentTarget.setPointerCapture(e.pointerId); grab.current = { x: e.clientX, by: 0 }; }}
            onPointerMove={(e) => { const held = grab.current; if (!held) return; held.by = Math.round((e.clientX - held.x) / (track.current!.clientWidth / days)); setShift(held.by); }}
            onPointerUp={drop} onPointerCancel={() => { grab.current = null; setShift(0); }} onClick={() => { if (shift === 0) onOpen(); }}>
            {item.progress !== null && <i style={{ width: `${item.progress * 100}%` }} />}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- The month, with only first and last days ----------

interface Mark { item: CalendarItem; what: 'on' | 'starts' | 'ends' }
const MARK = { on: '', starts: 'Starts: ', ends: 'Ends: ' } as const;

function Month({ from, weeks, month, today, way, items, onDay }: { from: Day; weeks: number; month: Day; today: Day; way: number; items: CalendarItem[]; onDay: (day: Day) => void }) {
  const marks = (day: Day): Mark[] => items.flatMap((item): Mark[] => (item.start === day && item.end === day ? [{ item, what: 'on' }] : item.start === day ? [{ item, what: 'starts' }] : item.end === day ? [{ item, what: 'ends' }] : []));
  return (
    <div className="calendar">
      <div className="week-days" aria-hidden="true">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <span key={d}>{d}</span>)}</div>
      <div className="month-page" style={{ '--way': way } as React.CSSProperties}>
        {Array.from({ length: weeks * 7 }, (_, i) => addDays(from, i)).map((day) => {
          const all = marks(day);
          const fits = all.length > 3 ? 2 : 3;
          return (
            <button key={day} type="button" className={`day ${day === today ? 'today' : ''} ${day.slice(0, 7) === month.slice(0, 7) ? '' : 'other'}`} aria-label={`${formatDay(day, { day: 'numeric', month: 'long' })}${all.length ? `: ${all.map((x) => MARK[x.what] + x.item.title).join('; ')}` : ''}`} aria-current={day === today ? 'date' : undefined} onClick={() => onDay(day)}>
              <b>{Number(day.slice(8))}</b>
              {all.slice(0, fits).map(({ item, what }) => <span key={item.id} className="mark-line" title={MARK[what] + item.title}><i className={`bead ${colorOf(item)}`} /><span>{MARK[what]}{item.title}</span></span>)}
              {all.length > fits && <small className="muted">{all.length - fits} more</small>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Everything that runs on one day, in full. */
function DayPlan({ day, items, onOpen, onAdd, onClose }: { day: Day; items: CalendarItem[]; onOpen: (item: CalendarItem) => void; onAdd: () => void; onClose: () => void }) {
  return (
    <Dialog title={formatDay(day, { weekday: 'long', day: 'numeric', month: 'long' })} onClose={onClose}>
      {items.length === 0 ? <p className="muted">Nothing on this day.</p> : <ul className="rounds plain">{items.map((i) => <li key={i.id}><button type="button" className="row-button" onClick={() => onOpen(i)}><i className={`bead ${colorOf(i)}`} /><span>{i.title}<small>{i.start === i.end ? groupOf(i).title : dates(i)}{done(i)}</small></span></button></li>)}</ul>}
      <div className="actions"><button type="button" className="primary" onClick={onAdd}>Add event</button>{items.length > 0 && <span className="muted">{plural(items.length, 'thing')} on this day</span>}</div>
    </Dialog>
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
