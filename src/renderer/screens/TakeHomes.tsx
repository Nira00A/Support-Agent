import { useEffect, useState } from 'react';
import { SENIORITY_NAMES, type Seniority, type TakeHomeSummary } from '../../shared/career.ts';
import type { QuestionMeta } from '../../shared/types.ts';
import { Busy, NeedsAgent, useAgent } from '../components/AgentTask.tsx';
import { Markdown } from '../components/LazyMarkdown.tsx';
import { Icon } from '../components/marks.tsx';
import { Result, toneOf } from '../components/Result.tsx';
import { Choice, Confirm, Dialog, Empty, Inline, PageHead, Pill } from '../components/ui.tsx';
import { arrive, content, duration, go, plural, toast, useAction, useCall, useKept, useRunning } from '../lib.ts';
import { levels } from './Interviews.tsx';

/** The questions name the time an expert needs at a whiteboard. Building it takes about this much longer. */
const BUILD = 4;
const LENGTHS = [60, 120, 180, 240, 2 * 1440, 5 * 1440];
const lengthName = (minutes: number) => (minutes >= 1440 ? plural(minutes / 1440, 'day') : duration(minutes));

export function TakeHomes() {
  const { data: library } = useCall('takeHomes.library');
  const { data: mine } = useCall('takeHomes.list');
  const { data: settings } = useCall('settings.get');
  const [starting, setStarting] = useState<QuestionMeta | 'own' | null>(null);
  if (!library || !mine || !settings) return null;
  const done = new Set(mine.map((t) => t.question));
  const { title } = content().index.roles.find((r) => r.id === settings.role)!;
  const fits = library.filter((q) => q.roles.length === 0 || q.roles.includes(settings.role));
  const others = library.filter((q) => !fits.includes(q));
  const row = (q: QuestionMeta) => (
    <li key={q.id}>
      <span><Inline text={q.title} /> {done.has(q.id) && <small className="muted">Started before</small>}</span>
      <Pill level={q.level} />
      <button type="button" onClick={() => setStarting(q)}>Start</button>
    </li>
  );
  return (
    <div className="page">
      <PageHead title="Take-homes" detail="Built in your own editor, against the clock, and reviewed the way a hiring team would."><button type="button" className="primary" onClick={() => setStarting('own')}>Write one for me</button></PageHead>
      {mine.length > 0 && <section className="stack after-head"><h2>Yours</h2><div className="cards">{mine.map((t) => <Mine key={t.id} item={t} />)}</div></section>}
      <section className="stack"><h2>For {title}</h2><ul className="rows card">{fits.map(row)}</ul></section>
      {others.length > 0 && <section className="stack after"><h2>From other roles</h2><ul className="rows card">{others.map(row)}</ul></section>}
      {starting && <Start of={starting === 'own' ? null : starting} onClose={() => setStarting(null)} />}
    </div>
  );
}

function Mine({ item: t }: { item: TakeHomeSummary }) {
  return (
    <a className="card link-card" href={`#/take-homes/${t.id}`}>
      <small>{SENIORITY_NAMES[t.seniority]}, {lengthName(t.minutes)}</small>
      <b>{t.title}</b>
      <span className={t.total !== null ? `tone ${toneOf(t.total)}` : 'muted'}>{t.status === 'running' ? <Until at={t.endsAt} /> : t.status === 'handed-in' ? 'Handed in, not reviewed yet' : `${t.total} of 100, ${t.verdict}`}</span>
    </a>
  );
}

function Start({ of, onClose }: { of: QuestionMeta | null; onClose: () => void }) {
  const [seniority, setSeniority] = useKept<Seniority>('seniority', 'mid');
  const [minutes, setMinutes] = useState(of ? LENGTHS.find((l) => l >= of.minutes * BUILD) ?? 240 : 180);
  const [about, setAbout] = useState('');
  const start = useAction('takeHomes.start', (id) => { onClose(); arrive('take-homes', `take-homes/${id}`, 'Your take-home is ready and its clock runs'); });
  const writing = useRunning('takeHomes.start').length > 0;
  const agent = useAgent();
  const own = of === null;
  return (
    <Dialog title={of ? of.title.replaceAll('`', '') : 'A new take-home'} onClose={onClose}>
      {writing && own ? <Busy job="take-home">{agent.name} is writing your assignment. This can take a minute or two.</Busy> : (
        <form className="fields" onSubmit={(e) => { e.preventDefault(); start.mutate({ ...(of ? { question: of.id } : { about }), minutes, seniority }); }}>
          {own && <NeedsAgent agent={agent} />}
          {own && <label>What should it be about? (optional)<input autoFocus value={about} placeholder="Ranking support tickets, evaluating a summariser" onChange={(e) => setAbout(e.target.value)} /></label>}
          <div><span className="label">Reviewed as</span><Choice label="Reviewed as" value={seniority} options={levels} onChange={setSeniority} /></div>
          <div><span className="label">Time</span><Choice label="Time" value={minutes} options={LENGTHS.map((l) => ({ value: l, label: lengthName(l) }))} onChange={setMinutes} /></div>
          <div className="actions"><button type="submit" className="primary" disabled={start.isPending || (own && !agent.ready)}>{own ? 'Write it and start the clock' : 'Start the clock'}</button>{own && <span className="muted">{agent.cost}</span>}</div>
        </form>
      )}
    </Dialog>
  );
}

/** How long there is, in words that change once a minute, or once a second near the end. */
function Until({ at }: { at: string }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const seconds = Math.round((Date.parse(at) - now) / 1000);
  const minutes = Math.ceil(Math.abs(seconds) / 60);
  if (seconds <= 0) return <span className="late">{minutes < 2 ? 'Time is up' : `${minutes >= 2880 ? plural(Math.floor(minutes / 1440), 'day') : duration(minutes)} over time`}</span>;
  return <span role="timer" className={seconds < 600 ? 'late' : undefined}>{seconds < 600 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : minutes >= 2880 ? plural(Math.floor(minutes / 1440), 'day') : duration(minutes)} left</span>;
}

export function TakeHomeScreen({ id }: { id: number }) {
  const { data, error, refetch } = useCall('takeHomes.get', id);
  const running = data?.status === 'running';
  // The files change in another program, so the folder is looked at again while this page is open.
  useEffect(() => {
    if (!running) return;
    void refetch();
    const timer = setInterval(() => void refetch(), 3000);
    return () => clearInterval(timer);
  }, [running, refetch]);
  const open = useAction('takeHomes.open', ({ editor, dir }) => toast(editor ? `Opened in ${editor}` : `Opened ${dir}`));
  const handIn = useAction('takeHomes.handIn');
  const review = useAction('takeHomes.review');
  const remove = useAction('takeHomes.remove', () => go('take-homes'));
  const reviewing = useRunning('takeHomes.review').some((r) => r.input === id);
  const agent = useAgent();
  const [asking, setAsking] = useState<'hand-in' | 'remove' | null>(null);
  if (error) return <div className="page narrow"><PageHead title="Take-home" back="take-homes" /><Empty>{error.message}</Empty></div>;
  if (!data) return null;
  const own = data.files.filter((f) => f.path !== 'NOTES.md');
  return (
    <div className="page">
      <PageHead title={data.title} back="take-homes" detail={`${SENIORITY_NAMES[data.seniority]}, ${lengthName(data.minutes)}`}>
        {data.status === 'running' && <span className="countdown"><Until at={data.endsAt} /></span>}
        <button type="button" onClick={() => open.mutate(id)}><Icon name="folder" />Open in editor</button>
        {data.status === 'running' && <button type="button" className="primary" disabled={own.length === 0} title={own.length === 0 ? 'Add your work to the folder first' : undefined} onClick={() => setAsking('hand-in')}>Hand in</button>}
      </PageHead>
      <div className="with-side wide-side">
        <div className="stack">
          {data.status === 'handed-in' && (reviewing
            ? <section className="card"><Busy job="take-home">{agent.name} is reading your files. This can take a few minutes.</Busy></section>
            : <section className="card finish"><h2>Ready for review</h2><p>{agent.name} reads {plural(data.files.length, 'file')} and reviews them like the hiring team would. It cannot run your code.</p><NeedsAgent agent={agent} /><div className="actions"><button type="button" className="primary" disabled={!agent.ready} onClick={() => review.mutate(id)}>Get the review</button><span className="muted">{agent.cost}</span></div></section>)}
          {data.result && <Result result={data.result} />}
          <section className="card"><h2>The assignment</h2><Markdown text={data.brief} /></section>
          {data.answer && <details className="card"><summary>What a strong solution looks like</summary><Markdown text={data.answer} /></details>}
        </div>
        <aside className="card">
          <h2>Your files</h2>
          {own.length === 0 ? <p className="muted">Write your solution in the folder. It holds the brief, and NOTES.md for your decisions. New files show up here by themselves.</p> : <p className="muted">Files that look like keys or passwords are left out.</p>}
          <ul className="files plain">{data.files.map((f) => <li key={f.path}><span>{f.path}</span><small className="muted">{f.bytes < 1024 ? `${f.bytes} B` : `${Math.round(f.bytes / 1024)} KB`}</small></li>)}</ul>
          <p><button type="button" className="quiet" onClick={() => setAsking('remove')}>Delete this take-home</button></p>
        </aside>
      </div>
      {asking === 'hand-in' && <Confirm title="Hand it in?" text="The clock stops, and the model answer becomes visible." action="Hand in" onConfirm={() => handIn.mutate(id)} onClose={() => setAsking(null)} />}
      {asking === 'remove' && <Confirm title="Delete this take-home?" text="It leaves the list. The folder with your files stays in your data folder." action="Delete" onConfirm={() => remove.mutate(id)} onClose={() => setAsking(null)} />}
    </div>
  );
}
