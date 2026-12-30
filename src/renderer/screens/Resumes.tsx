import { useState } from 'react';
import type { Requirement, Resume, ResumeMatch } from '../../shared/career.ts';
import { formatDay } from '../../shared/dates.ts';
import { Busy, NeedsAgent, useAgent } from '../components/AgentTask.tsx';
import { Icon, type IconName } from '../components/marks.tsx';
import { Score, toneOf } from '../components/Result.tsx';
import { Confirm, Dialog, Empty, PageHead } from '../components/ui.tsx';
import { arrive, content, go, plural, practiseTopic, toast, useAction, useCall, useKept, useRunning } from '../lib.ts';

export function Resumes({ view }: { view: string }) {
  const { data: resumes } = useCall('resumes.list');
  const { data: matches } = useCall('resumes.matches');
  const [editing, setEditing] = useState<Partial<Resume> | null>(null);
  const read = useAction('resumes.read', (found) => { if (found) setEditing(found); });
  if (!resumes || !matches) return null;
  const match = view ? matches.find((m) => m.id === Number(view)) : undefined;
  if (match) return <Match match={match} />;
  return (
    <div className="page">
      <PageHead title="Resume match" detail="See what a job asks for, what your resume proves, and which lines to rewrite.">
        <button type="button" onClick={() => setEditing({})}>Paste a resume</button><button type="button" className="primary" disabled={read.isPending} onClick={() => read.mutate(undefined)}>{read.isPending ? 'Reading' : 'Add from a file'}</button>
      </PageHead>
      <div className="with-side wide-side">
        {resumes.length === 0 ? <Empty>Add your resume first, as PDF, Word or text. It stays in your data folder.</Empty> : <Compare resumes={resumes} />}
        <aside className="stack">
          {resumes.length > 0 && <section className="card"><h2>Your resumes</h2><ul className="rounds plain">{resumes.map((r) => <li key={r.id}><button type="button" className="row-button" onClick={() => setEditing(r)}><Icon name="page" size={20} /><span>{r.name}<small>{r.applications ? `Sent with ${plural(r.applications, 'application')}` : `Added ${formatDay(r.addedOn, { day: 'numeric', month: 'short' })}`}</small></span></button></li>)}</ul></section>}
          {matches.length > 0 && <section className="card"><h2>Past matches</h2><ul className="rounds plain">{matches.map((m) => <li key={m.id}><a href={`#/resumes/${m.id}`}><span className={`grade ${toneOf(m.score)}`}>{m.score}</span><span>{m.title}<small>{m.resume}, {formatDay(m.day, { day: 'numeric', month: 'short' })}</small></span></a></li>)}</ul></section>}
        </aside>
      </div>
      {editing && <Editor value={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function Compare({ resumes }: { resumes: Resume[] }) {
  const [chosen, setChosen] = useKept('match-resume', 0);
  const [posting, setPosting] = useKept('match-posting', '');
  const match = useAction('resumes.match', (id) => { setPosting(''); arrive('resumes', `resumes/${id}`, 'Your resume match is ready'); });
  const matching = useRunning('resumes.match').length > 0;
  const agent = useAgent();
  const resume = resumes.find((r) => r.id === chosen) ?? resumes[0]!;
  if (matching) return <section className="card"><Busy job="match">{agent.name} is holding {resume.name} against the job. This can take a minute.</Busy></section>;
  return (
    <form className="card fields" onSubmit={(e) => { e.preventDefault(); match.mutate({ resume: resume.id, posting }); }}>
      <label>Resume<select value={resume.id} onChange={(e) => setChosen(Number(e.target.value))}>{resumes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
      <label>Job description<textarea className="tall" value={posting} placeholder="Paste the whole text of the job posting" onChange={(e) => setPosting(e.target.value)} /></label>
      <p className="hint">Email addresses, phone numbers and links are taken out before {agent.name} reads the resume.</p>
      <NeedsAgent agent={agent} />
      <div className="actions"><button type="submit" className="primary" disabled={!agent.ready || posting.trim().length < 80}>Check the match</button><span className="muted">{agent.cost}</span></div>
    </form>
  );
}

const MET: Record<Requirement['met'], [label: string, icon: IconName, tone: string]> = { yes: ['Shown', 'check', 'solid'], partly: ['Partly', 'right', 'shaky'], no: ['Missing', 'close', 'missed'] };

function Match({ match: m }: { match: ResumeMatch }) {
  const [removing, setRemoving] = useState(false);
  const remove = useAction('resumes.removeMatch', () => go('resumes'));
  const missing = m.requirements.filter((r) => r.met !== 'yes' && r.topic);
  const order = { no: 0, partly: 1, yes: 2 };
  const sorted = [...m.requirements].sort((a, b) => Number(b.must) - Number(a.must) || order[a.met] - order[b.met]);
  return (
    <div className="page">
      <PageHead title={m.title} back="resumes" detail={`${m.resume}, ${formatDay(m.day)}`}><button type="button" className="quiet" onClick={() => setRemoving(true)}>Delete</button></PageHead>
      <div className="with-side wide-side">
        <div className="stack">
          <section className="card verdict"><Score value={m.score} label="Match" /><div><h2>{m.score >= 75 ? 'Worth sending now' : m.score >= 50 ? 'Worth sending after the rewrites' : 'A stretch with this resume'}</h2><p>{m.summary}</p></div></section>
          <section className="card">
            <h2>What the job asks for</h2>
            <ul className="needs plain">{sorted.map((r) => { const [label, icon, tone] = MET[r.met]; return <li key={r.need}><span><b>{r.need}</b> {!r.must && <small className="muted">nice to have</small>}{r.proof && <p>{r.proof}</p>}</span><span className={`rated ${tone}`}><Icon name={icon} />{label}</span></li>; })}</ul>
          </section>
          {m.rewrites.length > 0 && <section className="card"><h2>Lines to rewrite</h2><p className="muted">Keep only what is true. Numbers in brackets are for you to fill in.</p><ol className="rewrites plain">{m.rewrites.map((r) => <li key={r.after}><p className="before">{r.before}</p><p className="after-line">{r.after}</p><p className="muted">{r.why}</p><button type="button" className="quiet" onClick={() => void navigator.clipboard.writeText(r.after).then(() => toast('Copied'))}><Icon name="copy" />Copy</button></li>)}</ol></section>}
        </div>
        <aside className="card">
          <h2>Close the gaps</h2>
          {missing.length === 0 ? <p className="muted">Nothing here maps to a topic you can study.</p> : <ul className="plain moves">{[...new Set(missing.map((r) => r.topic))].map((id) => <li key={id}><a href="#/practice" onClick={() => practiseTopic(id)}><span>{content().index.topics.find((t) => t.id === id)?.title}</span><small>{missing.filter((r) => r.topic === id).map((r) => r.need).join(', ')}</small></a></li>)}</ul>}
          <p className="hint">The score counts what the job insists on twice as much as what it would like.</p>
        </aside>
      </div>
      {removing && <Confirm title="Delete this match?" text="The resume stays." action="Delete" onConfirm={() => remove.mutate(m.id)} onClose={() => setRemoving(false)} />}
    </div>
  );
}

function Editor({ value, onClose }: { value: Partial<Resume>; onClose: () => void }) {
  const [name, setName] = useState(value.name ?? '');
  const [text, setText] = useState(value.text ?? '');
  const [removing, setRemoving] = useState(false);
  const save = useAction('resumes.save', () => { toast('Resume saved'); onClose(); });
  const remove = useAction('resumes.remove', onClose);
  if (removing) return <Confirm title={`Delete ${value.name}?`} text="Its matches are deleted too. Applications that used it stay." action="Delete" onConfirm={() => remove.mutate(value.id!)} onClose={() => setRemoving(false)} />;
  return (
    <Dialog title={value.id ? 'Resume' : 'New resume'} onClose={onClose} wide>
      <form className="fields" onSubmit={(e) => { e.preventDefault(); save.mutate({ ...(value.id ? { id: value.id } : {}), name, text }); }}>
        <label>Name<input autoFocus required maxLength={120} value={name} placeholder="Applied AI, March" onChange={(e) => setName(e.target.value)} /></label>
        <label>Text<textarea className="tall" required value={text} onChange={(e) => setText(e.target.value)} /></label>
        <p className="hint">Check that the text reads well. This is also what the software at many companies sees.</p>
        <div className="actions"><button type="submit" className="primary" disabled={save.isPending || !name.trim() || text.trim().length < 100}>Save</button><button type="button" onClick={onClose}>Cancel</button>{value.id && <button type="button" className="quiet push" onClick={() => setRemoving(true)}>Delete</button>}</div>
      </form>
    </Dialog>
  );
}
