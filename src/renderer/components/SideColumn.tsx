import { useState } from 'react';
import { addDays, daysBetween, formatDay, localDay, weekday } from '../../shared/dates.ts';
import { shade } from '../../shared/scoring.ts';
import { content, go, plural, useAction, useCall } from '../lib.ts';
import { DayDialog } from './ActivityGrid.tsx';
import { Icon } from './marks.tsx';
import { Dialog, Meter } from './ui.tsx';

/** Focus, progress, the month and playlists: the column beside the main pages. */
export function SideColumn() {
  return <aside className="side" aria-label="Your progress and activity"><FocusCard /><Progress /><Month /><Playlists /><Starred /></aside>;
}

function FocusCard() {
  const { data: focus } = useCall('focus.get');
  const [goal, setGoal] = useState('');
  const set = useAction('focus.set', () => setGoal(''));
  const clear = useAction('focus.clear');
  const steps = focus?.steps ?? [];
  const next = steps.findIndex((s) => !s.done);
  return (
    <section className="card">
      <h2>Focus {focus && <button type="button" className="quiet" onClick={() => clear.mutate(undefined)}>Clear</button>}</h2>
      {focus ? (
        <>
          <p><strong>{focus.goal}</strong></p>
          <ol className="focus-steps">{steps.map((s, i) => <li key={s.id} className={s.done ? 'done' : i === next ? 'next' : undefined}><a href={`#/lesson/${s.id}`}><i>{s.done && <Icon name="check" size={12} />}</i>{s.title}</a></li>)}</ol>
          {next < 0 && <p className="good">You finished this path.</p>}
        </>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); if (goal.trim()) set.mutate(goal); }}>
          <p className="muted">Name a goal and get a path to it, one step at a time.</p>
          <div className="field-with-button"><input aria-label="Your goal" value={goal} placeholder="Build a RAG system" onChange={(e) => setGoal(e.target.value)} /><button type="submit" className="icon-button" aria-label="Make a path" disabled={!goal.trim() || set.isPending}><Icon name="right" /></button></div>
        </form>
      )}
    </section>
  );
}

function Progress() {
  const { data: ratings } = useCall('progress.ratings');
  const { data: map } = useCall('progress.map');
  const { data: passed } = useCall('exercises.passed');
  const { data: leet } = useCall('leetcode.state');
  const { data: problems } = useCall('leetcode.problems');
  if (!ratings || !map || !passed || !leet || !problems) return <section className="card" aria-busy="true"><h2>Your progress</h2></section>;
  const { questions, exercises } = content().index;
  const answered = questions.filter((q) => q.id in ratings).length;
  const levels = map.flatMap((s) => s.levels);
  const solved = new Set(leet.solved.map((s) => s.slug));
  const nc = problems.filter((p) => p.nc150);
  const rows: [string, number, number, string][] = [
    ['Lessons on your path', levels.filter((l) => l.status === 'done' || l.status === 'known').length, levels.length, 'roadmap'],
    ['Exercises', exercises.filter((e) => passed.includes(e.id)).length, exercises.length, 'practice/exercises'],
    ['NeetCode 150', nc.filter((p) => solved.has(p.slug)).length, nc.length, 'leetcode'],
  ];
  return (
    <section className="card">
      <h2>Your progress</h2>
      <p className="big-line"><span><b>{answered}</b> <span className="muted">/ {questions.length.toLocaleString('en')} questions</span></span><span className="good">{((answered / questions.length) * 100).toFixed(1)}%</span></p>
      <Meter value={answered / questions.length} label="Questions answered" />
      <ul className="progress-rows">{rows.map(([name, n, of, route]) => <li key={name}><a href={`#/${route}`}><span>{name}</span><span className="muted">{n} / {of}</span></a><Meter value={of ? n / of : 0} color="green" label={name} /></li>)}</ul>
    </section>
  );
}

function Month() {
  const today = localDay();
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [y, m] = today.split('-').map(Number) as [number, number];
  const first = localDay(new Date(y, m - 1 + offset, 1));
  const last = localDay(new Date(y, m + offset, 0));
  const { data } = useCall('activity.range', { from: first, to: last });
  const points = new Map((data ?? []).map((d) => [d.day, d.points]));
  const days = Array.from({ length: Number(last.slice(8)) }, (_, i) => addDays(first, i));
  const total = [...points.values()].reduce((a, b) => a + b, 0);
  return (
    <section className="card month" aria-label="Activity this month">
      <header>
        <button type="button" className="icon-button" aria-label="Previous month" onClick={() => setOffset(offset - 1)}><Icon name="left" /></button>
        <div><b>{formatDay(first, { month: 'long', year: 'numeric' })}</b><small className="muted">{total ? plural(total, 'point') : 'Nothing yet'}</small></div>
        <button type="button" className="icon-button" aria-label="Next month" disabled={offset >= 0} onClick={() => setOffset(offset + 1)}><Icon name="right" /></button>
      </header>
      <div key={first} className="month-grid">
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <span key={i} aria-hidden="true">{d}</span>)}
        {days.map((day, i) => {
          const n = points.get(day) ?? 0;
          return <button key={day} type="button" className={`shade-${shade(n)} ${day === today ? 'today' : ''}`} disabled={day > today} style={{ '--n': i, ...(i === 0 ? { gridColumnStart: weekday(first) + 1 } : {}) } as React.CSSProperties} aria-label={`${formatDay(day, { day: 'numeric', month: 'long' })}: ${n ? plural(n, 'point') : 'nothing logged'}`} onClick={() => setOpen(day)}>{Number(day.slice(8))}</button>;
        })}
      </div>
      <p className="scale" aria-hidden="true">Less {[0, 1, 2, 3, 4].map((s) => <i key={s} className={`shade-${s}`} />)} More</p>
      {open && <DayDialog day={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

/** The hackathons the owner starred, soonest deadline first. */
function Starred() {
  const { data: stars } = useCall('stars.list', 'hackathon');
  const { data: list } = useCall('hackathons.list');
  const today = localDay();
  const starred = (list ?? []).filter((h) => stars?.includes(h.id) && h.endsOn >= today);
  return (
    <section className="card">
      <h2><a href="#/my-hackathons">My hackathons</a></h2>
      {starred.length ? <ul className="plain-links">{starred.slice(0, 6).map((h) => <li key={h.id}><a href={`#/hackathons/${h.id}`}><span>{h.title}</span><span className="muted">{h.endsOn === today ? 'Today' : `${daysBetween(today, h.endsOn)} d`}</span></a></li>)}</ul> : <p className="muted">Star a hackathon to keep it here.</p>}
    </section>
  );
}

function Playlists() {
  const { data: lists } = useCall('playlists.list');
  const { data: ratings } = useCall('progress.ratings');
  const [title, setTitle] = useState<string | null>(null);
  const save = useAction('playlists.save', (id) => { setTitle(null); go(`practice/list-${id}`); });
  return (
    <section className="card">
      <h2>My playlists <button type="button" className="icon-button" aria-label="New playlist" onClick={() => setTitle('')}><Icon name="plus" /></button></h2>
      {lists?.length ? <ul className="plain-links">{lists.map((l) => <li key={l.id}><a href={`#/practice/list-${l.id}`}><span>{l.title}</span><span className="muted">{l.questions.filter((q) => ratings && q in ratings).length} / {l.questions.length}</span></a></li>)}</ul> : <p className="muted">Collect questions for one round or company.</p>}
      {title !== null && (
        <Dialog title="New playlist" onClose={() => setTitle(null)}>
          <form className="fields" onSubmit={(e) => { e.preventDefault(); save.mutate({ title, questions: [] }); }}>
            <label>Name<input autoFocus required value={title} placeholder="RAG round" onChange={(e) => setTitle(e.target.value)} /></label>
            <div className="actions"><button type="submit" className="primary" disabled={!title.trim()}>Create playlist</button></div>
          </form>
        </Dialog>
      )}
    </section>
  );
}
