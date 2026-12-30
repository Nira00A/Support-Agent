import { lazy, Suspense, useRef, useState } from 'react';
import { daysBetween, formatDay, localDay } from '../../shared/dates.ts';
import { paysMoney } from '../../shared/prizes.ts';
import type { Hackathon, HackathonIdea } from '../../shared/types.ts';
import { Icon } from '../components/marks.tsx';
import { NotePanel } from '../components/NotePanel.tsx';
import { SideColumn } from '../components/SideColumn.tsx';
import { Thinking } from '../components/Thinking.tsx';
import { Confirm, Dialog, Empty, Meter, PageHead, StarButton } from '../components/ui.tsx';
import type { WorkflowHandle } from '../components/Workflow.tsx';
import { ago, go, goBack, openLink, plural, toast, useAction, useCall, useKept, useRunning } from '../lib.ts';

const Workflow = lazy(async () => ({ default: (await import('../components/Workflow.tsx')).Workflow }));

const SITES = [['Devpost', 'https://devpost.com/hackathons?challenge_type=all&sort_by=Submission+Deadline&status[]=open'], ['Unstop', 'https://unstop.com/hackathons'], ['Devfolio', 'https://devfolio.co/hackathons'], ['MLH', 'https://www.mlh.com/events'], ['Kaggle', 'https://www.kaggle.com/competitions']] as const;
const left = (h: Hackathon) => daysBetween(localDay(), h.endsOn);
const leftText = (h: Hackathon) => { const n = left(h); return n < 0 ? `Ended ${formatDay(h.endsOn, { day: 'numeric', month: 'short' })}` : n === 0 ? 'Ends today' : `${plural(n, 'day')} left`; };
const share = (h: Hackathon) => (h.steps.length ? h.steps.filter((s) => s.done).length / h.steps.length : 0);

export function Hackathons() {
  const { data: list } = useCall('hackathons.list');
  const { data: state } = useCall('hackathons.state');
  const { data: settings } = useCall('settings.get');
  const [filter, setFilter] = useKept('hack-filter', { query: '', site: '', place: '', prize: '' });
  const [adding, setAdding] = useState(false);
  const refresh = useAction('hackathons.refresh');
  if (!list || !state || !settings) return null;
  const set = (changes: Partial<typeof filter>) => setFilter({ ...filter, ...changes });
  const words = filter.query.toLowerCase().split(/\s+/).filter(Boolean);
  const match = (h: Hackathon) => (!filter.site || h.site === filter.site) && (!filter.place || h.online === (filter.place === 'online')) && (!filter.prize || paysMoney(h.prize) === (filter.prize === 'paid')) && words.every((w) => `${h.title} ${h.themes.join(' ')} ${h.place}`.toLowerCase().includes(w));
  const joined = list.filter((h) => h.joined && left(h) >= 0);
  const past = list.filter((h) => left(h) < 0).reverse();
  const open = list.filter((h) => !h.joined && left(h) >= 0 && match(h));
  const failed = state.sources.filter((s) => s.error);
  return (
    <div className="page">
      <PageHead title="Hackathons" detail={refresh.isPending ? 'Looking for new ones' : state.sync.succeededAt ? `Updated ${ago(state.sync.succeededAt)}, once every 24 hours` : settings.hackathonsOn ? 'Updated once every 24 hours' : 'Automatic updates are off'}>
        <button type="button" disabled={refresh.isPending} onClick={() => refresh.mutate(undefined)}><Icon name="refresh" />{refresh.isPending ? 'Updating' : 'Update now'}</button><button type="button" className="primary" onClick={() => setAdding(true)}>Add one</button>
      </PageHead>
      <div className="with-side">
        <div className="stack">
          {joined.length > 0 && <section><h2>Joined</h2><div className="cards">{joined.map((h) => <Card key={h.id} h={h} />)}</div></section>}
          <section>
            <h2>Open now</h2>
            <div className="card filters"><div>
              <input type="search" aria-label="Search hackathons" value={filter.query} placeholder="Name, theme or city" onChange={(e) => set({ query: e.target.value })} />
              <select aria-label="Site" value={filter.site} onChange={(e) => set({ site: e.target.value })}><option value="">Every site</option>{[...new Set(list.map((h) => h.site))].sort().map((s) => <option key={s}>{s}</option>)}</select>
              <select aria-label="Place" value={filter.place} onChange={(e) => set({ place: e.target.value })}><option value="">Anywhere</option><option value="online">Online</option><option value="city">In a city</option></select>
              <select aria-label="Prize money" value={filter.prize} onChange={(e) => set({ prize: e.target.value })}><option value="">Paid and unpaid</option><option value="paid">Paid, with prize money</option><option value="unpaid">Unpaid</option></select>
            </div></div>
            {failed.length > 0 && <p className="notice">{failed.map((s) => s.name).join(', ')} did not answer at the last update. <a href="#/settings/apps">See why</a></p>}
            {open.length > 0 ? <div className="cards">{open.slice(0, 60).map((h) => <Card key={h.id} h={h} />)}</div> : <Empty>{list.some((h) => !h.joined && left(h) >= 0) ? 'Nothing matches these filters.' : 'Nothing is listed yet. Update now, or add one you found yourself.'}</Empty>}
          </section>
          {past.length > 0 && <section><h2>Finished</h2><ul className="rows">{past.map((h) => <li key={h.id}><a href={`#/hackathons/${h.id}`}><span>{h.title}</span><span className="muted">{leftText(h)}</span></a></li>)}</ul></section>}
          <p className="hint">Browse on {SITES.map(([name, url], i) => <span key={name}>{i > 0 && ', '}<button type="button" className="link" onClick={() => openLink(url)}>{name}</button></span>)}. If you join one there, add it here with its link.</p>
        </div>
        <SideColumn />
      </div>
      {adding && <Add onClose={() => setAdding(false)} />}
    </div>
  );
}

/** The starred ones, in one place under Learn. */
export function MyHackathons() {
  const { data: list } = useCall('hackathons.list');
  const { data: stars } = useCall('stars.list', 'hackathon');
  if (!list || !stars) return null;
  const starred = list.filter((h) => stars.includes(h.id));
  const [open, ended] = [starred.filter((h) => left(h) >= 0), starred.filter((h) => left(h) < 0).reverse()];
  return (
    <div className="page">
      <PageHead title="My hackathons" detail="The ones you starred, soonest deadline first."><a className="button" href="#/hackathons">Find more</a></PageHead>
      <div className="with-side">
        <div className="stack">
          {starred.length === 0 && <Empty>Nothing is starred yet. Press the star on any <a href="#/hackathons">hackathon</a> to keep it here.</Empty>}
          {open.length > 0 && <div className="cards">{open.map((h) => <Card key={h.id} h={h} />)}</div>}
          {ended.length > 0 && <section><h2>Finished</h2><div className="cards">{ended.map((h) => <Card key={h.id} h={h} />)}</div></section>}
        </div>
        <SideColumn />
      </div>
    </div>
  );
}

function Card({ h }: { h: Hackathon }) {
  const join = useAction('hackathons.join', () => { toast('Added to your calendar'); });
  return (
    <article className="card hack">
      <p><span className="muted">{h.site}, {h.online ? 'online' : h.place || 'place not given'}</span><span className={left(h) >= 0 && left(h) <= 7 ? 'soon' : 'muted'}>{leftText(h)}</span><StarButton kind="hackathon" id={h.id} quiet /></p>
      <h3><a href={`#/hackathons/${h.id}`}>{h.title}</a></h3>
      {h.prize && <p className="muted">Prize: {h.prize}</p>}
      {h.joined ? <Meter value={share(h)} color="blue" label="Steps done" /> : h.themes.length > 0 && <div className="chips">{h.themes.slice(0, 3).map((t) => <span key={t} className="chip">{t}</span>)}</div>}
      <div className="actions">{h.joined ? <a className="button" href={`#/hackathons/${h.id}`}>Open steps</a> : left(h) >= 0 && <button type="button" className="light" onClick={() => join.mutate({ id: h.id, on: true })}>I joined this</button>}<a className="button" href={`#/hackathons/${h.id}`}>{h.ideas.length ? plural(h.ideas.length, 'idea') : 'Ideas'}</a></div>
    </article>
  );
}

function Add({ onClose }: { onClose: () => void }) {
  const [v, setV] = useState({ title: '', url: '', startsOn: '', endsOn: '', place: '', prize: '' });
  const add = useAction('hackathons.add', (id) => { onClose(); go(`hackathons/${id}`); });
  const set = (changes: Partial<typeof v>) => setV({ ...v, ...changes });
  return (
    <Dialog title="Add a hackathon" onClose={onClose}>
      <form className="fields" onSubmit={(e) => { e.preventDefault(); add.mutate({ title: v.title, url: v.url.trim(), startsOn: v.startsOn || null, endsOn: v.endsOn, place: v.place.trim(), prize: v.prize.trim() }); }}>
        <label>Name<input autoFocus required value={v.title} onChange={(e) => set({ title: e.target.value })} /></label>
        <label>Link (optional)<input type="url" value={v.url} placeholder="https://" onChange={(e) => set({ url: e.target.value })} /></label>
        <div className="pair"><label>Starts (optional)<input type="date" value={v.startsOn} onChange={(e) => set({ startsOn: e.target.value })} /></label><label>Deadline<input type="date" required value={v.endsOn} min={v.startsOn} onChange={(e) => set({ endsOn: e.target.value })} /></label></div>
        <div className="pair"><label>City, or empty for online<input value={v.place} onChange={(e) => set({ place: e.target.value })} /></label><label>Prize (optional)<input value={v.prize} placeholder="$5,000" onChange={(e) => set({ prize: e.target.value })} /></label></div>
        <div className="actions"><button type="submit" className="primary" disabled={add.isPending}>Add to calendar</button></div>
      </form>
    </Dialog>
  );
}

export function HackathonScreen({ id }: { id: string }) {
  const { data: list } = useCall('hackathons.list');
  const h = list?.find((x) => x.id === id);
  const [leaving, setLeaving] = useState(false);
  const join = useAction('hackathons.join');
  const flow = useRef<WorkflowHandle>(null);
  if (!list) return null;
  if (!h) return <div className="page"><PageHead title="No longer listed" back="hackathons" detail="Its site stopped listing it, or it has ended." /></div>;
  return (
    <div className="page">
      <PageHead title={h.title} back="hackathons" detail={`${h.site}, ${h.online ? 'online' : h.place || 'place not given'}. ${h.startsOn ? `${formatDay(h.startsOn, { day: 'numeric', month: 'long' })} to ` : 'Ends '}${formatDay(h.endsOn, { day: 'numeric', month: 'long', year: 'numeric' })}. ${leftText(h)}.`}>
        <StarButton kind="hackathon" id={id} />
        {h.url && <button type="button" onClick={() => openLink(h.url)}><Icon name="out" />Open its page</button>}
        {h.joined ? <button type="button" onClick={() => setLeaving(true)}>{h.own ? 'Remove' : 'Leave'}</button> : <button type="button" className="primary" onClick={() => join.mutate({ id, on: true })}>I joined this</button>}
      </PageHead>
      <div className="with-note">
        <div className="stack">
          {(h.prize || h.themes.length > 0) && <p className="facts">{h.prize && <span>Prize: {h.prize}</span>}{h.themes.map((t) => <span key={t} className="chip">{t}</span>)}</p>}
          {h.joined && <Steps h={h} />}
          <Ideas h={h} onUse={(i) => flow.current?.add(`${i.title}\n${i.pitch}`)} />
        </div>
        <NotePanel item={`hackathon/${id}`} title={h.title} />
      </div>
      <Suspense><Workflow ref={flow} hackathon={id} /></Suspense>
      {leaving && <Confirm title={h.own ? `Remove ${h.title}?` : `Leave ${h.title}?`} text={h.own ? 'It goes from your list and calendar, with its star, ideas and workflow. Your note stays.' : 'It goes from your calendar. Its steps are kept in case you rejoin, and nothing changes on its site.'} action={h.own ? 'Remove' : 'Leave'} onConfirm={() => { join.mutate({ id, on: false }); if (h.own) goBack('hackathons'); }} onClose={() => setLeaving(false)} />}
    </div>
  );
}

function Ideas({ h, onUse }: { h: Hackathon; onUse: (idea: HackathonIdea) => void }) {
  const get = useAction('hackathons.ideas');
  const running = useRunning('hackathons.ideas').find((r) => r.input === h.id);
  // Ideas that arrive while the page is open come in one after the other.
  const [had] = useState(h.ideas.length);
  const fresh = h.ideas.length - had;
  return (
    <section className="card">
      <header className="section-head"><h2>Ideas</h2>{h.ideas.length > 0 && <span className="count">{h.ideas.length}</span>}{!running && <button type="button" className="push" onClick={() => get.mutate(h.id)}>{h.ideas.length ? 'Three more ideas' : 'Get three ideas'}</button>}</header>
      {running && <Thinking since={running.since} known={h.ideas.length} />}
      {h.ideas.length === 0 && !running && <p className="muted">Your agent suggests projects that fit your role and what you have studied. It reads every idea you already have, so new ones differ. It uses one or two calls from your plan.</p>}
      {h.ideas.length > 0 && (
        <ul className="ideas">
          {[...h.ideas].reverse().map((i, n) => (
            <li key={h.ideas.length - n} className={n < fresh ? 'fresh' : undefined} style={{ '--n': n % 3 } as React.CSSProperties}>
              <h3>{i.title}</h3>
              {(i.who || i.method) && <p className="facts">{i.who && <span>For {i.who}</span>}{i.method && <span className="chip">{i.method}</span>}</p>}
              <p>{i.pitch}</p><details><summary>How to build it</summary><p>{i.build}</p></details>
              <button type="button" className="quiet" onClick={() => onUse(i)}><Icon name="plus" size={13} />Add to workflow</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Steps({ h }: { h: Hackathon }) {
  const [text, setText] = useState('');
  const tick = useAction('hackathons.tick');
  const save = useAction('hackathons.steps', () => setText(''));
  const change = (steps: { id?: number; text: string; done: boolean }[]) => save.mutate({ id: h.id, steps });
  return (
    <section className="card">
      <header className="section-head"><h2>Steps</h2><span className="muted">{h.steps.filter((s) => s.done).length} of {h.steps.length} done</span></header>
      <Meter value={share(h)} color="blue" label="Steps done" />
      <ul className="checklist">{h.steps.map((s) => <li key={s.id} className={s.done ? 'done' : undefined}><label className="check"><input type="checkbox" checked={s.done} onChange={(e) => tick.mutate({ id: s.id, done: e.target.checked })} />{s.text}</label><button type="button" className="icon-button" aria-label={`Remove ${s.text}`} onClick={() => change(h.steps.filter((x) => x.id !== s.id))}><Icon name="close" size={13} /></button></li>)}</ul>
      <form className="join" onSubmit={(e) => { e.preventDefault(); if (text.trim()) change([...h.steps, { text: text.trim(), done: false }]); }}><input aria-label="New step" value={text} placeholder="Add a step" onChange={(e) => setText(e.target.value)} /><button type="submit" disabled={!text.trim()}>Add</button></form>
    </section>
  );
}
