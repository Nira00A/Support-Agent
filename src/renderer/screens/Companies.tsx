import { useState } from 'react';
import { SENIORITY_NAMES, type CompanyPlan, type CompanyTask, type Seniority } from '../../shared/career.ts';
import { addDays, daysBetween, formatDay } from '../../shared/dates.ts';
import { Busy, NeedsAgent, useAgent } from '../components/AgentTask.tsx';
import { Choice, Confirm, Dialog, Empty, Meter, PageHead } from '../components/ui.tsx';
import { arrive, content, go, keep, plural, practiseTopic, useAction, useCall, useKept, useRunning } from '../lib.ts';
import { levels, type Wanted } from './Interviews.tsx';

const tasksOf = (p: CompanyPlan) => p.days.reduce((n, d) => n + d.tasks.length, 0);
const when = (p: CompanyPlan, today: string) => { const left = p.interviewOn ? daysBetween(today, p.interviewOn) : null; return left === null ? 'No date yet' : left < 0 ? `Was on ${formatDay(p.interviewOn!)}` : left === 0 ? 'Today' : `${plural(left, 'day')} left`; };

export function Companies() {
  const { data } = useCall('companies.list');
  const { data: today } = useCall('today.get');
  const [adding, setAdding] = useState(false);
  const writing = useRunning('companies.write').length > 0;
  if (!data || !today) return null;
  return (
    <div className="page">
      <PageHead title="Company plans" detail="Paste a job description and get the rounds to expect and a plan for the days you have."><button type="button" className="primary" onClick={() => setAdding(true)}>New plan</button></PageHead>
      {data.length === 0 && !writing && <Empty>No plans yet. When you get an interview, or want one, paste its job description here.</Empty>}
      {writing && !adding && <p className="notice">A plan is being written. It appears here when it is ready.</p>}
      <div className="cards">
        {data.map((p) => (
          <a key={p.id} className="card link-card" href={`#/companies/${p.id}`}>
            <small>{SENIORITY_NAMES[p.seniority]}, {when(p, today.day)}</small><b>{p.company}</b>
            <span className="muted">{p.done.length} of {plural(tasksOf(p), 'task')} done</span><Meter value={p.done.length / Math.max(1, tasksOf(p))} />
          </a>
        ))}
      </div>
      {adding && <NewPlan onClose={() => setAdding(false)} />}
    </div>
  );
}

function NewPlan({ onClose }: { onClose: () => void }) {
  const [company, setCompany] = useState('');
  const [posting, setPosting] = useState('');
  const [seniority, setSeniority] = useKept<Seniority>('seniority', 'mid');
  const [interviewOn, setInterviewOn] = useState('');
  const write = useAction('companies.write', (id) => { onClose(); arrive('companies', `companies/${id}`, 'Your company plan is ready'); });
  const agent = useAgent();
  return (
    <Dialog title="New company plan" onClose={onClose} wide>
      {write.isPending ? <Busy job="company">{agent.name} is planning your days for {company}. You can close this, and the plan appears in the list.</Busy> : (
        <form className="fields" onSubmit={(e) => { e.preventDefault(); write.mutate({ company, posting, seniority, interviewOn: interviewOn || null }); }}>
          <NeedsAgent agent={agent} />
          <div className="form-grid">
            <label>Company<input autoFocus required value={company} onChange={(e) => setCompany(e.target.value)} /></label>
            <label>Interview on (optional)<input type="date" value={interviewOn} onChange={(e) => setInterviewOn(e.target.value)} /></label>
          </div>
          <div><span className="label">Level</span><Choice label="Level" value={seniority} options={levels} onChange={setSeniority} /></div>
          <label>Job description<textarea className="tall" required value={posting} placeholder="Paste the whole text of the job posting" onChange={(e) => setPosting(e.target.value)} /></label>
          <p className="hint">{agent.name} plans from this text alone. It cannot look the company up, so it does not know their real process.</p>
          <div className="actions"><button type="submit" className="primary" disabled={!agent.ready || posting.trim().length < 80 || !company.trim()}>Make the plan</button><span className="muted">{agent.cost}</span></div>
        </form>
      )}
    </Dialog>
  );
}

export function CompanyScreen({ id }: { id: number }) {
  const { data } = useCall('companies.list');
  const { data: today } = useCall('today.get');
  const tick = useAction('companies.tick');
  const move = useAction('companies.reschedule');
  const remove = useAction('companies.remove', () => go('companies'));
  const [removing, setRemoving] = useState(false);
  if (!data || !today) return null;
  const plan = data.find((p) => p.id === id);
  if (!plan) return <div className="page narrow"><PageHead title="Company plan" back="companies" /><Empty>That plan was deleted.</Empty></div>;
  const wanted: Wanted = { plan: id, company: plan.company, seniority: plan.seniority };
  const mock = (topic = '') => { keep('mock-for', wanted); keep('mock-round', topic ? 'topic' : 'technical'); if (topic) keep('mock-topic', topic); keep('seniority', plan.seniority); go('mock'); };
  const open = (t: CompanyTask) => (t.kind === 'mock' ? () => mock(t.ref) : t.kind === 'design' ? () => { keep('seniority', plan.seniority); go('design'); } : t.kind === 'question' ? () => { practiseTopic(t.ref); go('practice'); } : t.kind === 'lesson' ? () => go(`lesson/${t.ref}`) : null);
  const { topics } = content().index;
  return (
    <div className="page">
      <PageHead title={plan.company} back="companies" detail={`${SENIORITY_NAMES[plan.seniority]}. ${when(plan, today.day)}.`}>
        <label className="path-select">Interview <input type="date" value={plan.interviewOn ?? ''} onChange={(e) => move.mutate({ id, interviewOn: e.target.value || null })} /></label>
        <button type="button" className="primary" onClick={() => mock()}>Mock interview</button>
      </PageHead>
      <div className="with-side wide-side">
        <div className="stack">
          <section className="card"><h2>What they are looking for</h2><p>{plan.summary}</p>{plan.topics.length > 0 && <ul className="reasons plain">{plan.topics.map((t) => <li key={t.topic}><b>{topics.find((x) => x.id === t.topic)?.title}</b> <span className="muted">{t.why}</span></li>)}</ul>}</section>
          {plan.days.map((d, i) => {
            const day = addDays(plan.startsOn, i);
            return (
              <section key={i} className={day === today.day ? 'card on-now' : 'card'}>
                <header className="section-head"><h2>{d.title}</h2><span className="muted push">{day === today.day ? 'Today' : formatDay(day)}</span></header>
                <ul className="plan">{d.tasks.map((t, n) => {
                  const key = `${i}.${n}`;
                  const done = plan.done.includes(key);
                  const go = open(t);
                  return <li key={key} className={done ? 'done' : undefined}><input type="checkbox" checked={done} aria-label={`${t.text} done`} onChange={(e) => tick.mutate({ id, task: key, on: e.target.checked })} /><span className="task">{t.text}</span>{go && <button type="button" className="quiet" onClick={go}>{t.kind === 'lesson' ? 'Open lesson' : t.kind === 'question' ? 'Practise' : 'Start'}</button>}</li>;
                })}</ul>
              </section>
            );
          })}
        </div>
        <aside className="stack">
          <section className="card"><h2>Likely rounds</h2><ol className="round-list plain">{plan.rounds.map((r) => <li key={r.title}><b>{r.title}</b> <small className="muted">{r.stated ? 'In the job description' : 'Usual for this job'}</small><p>{r.why}</p><p className="muted">{r.prepare}</p></li>)}</ol></section>
          {plan.ask.length > 0 && <section className="card"><h2>Ask them</h2><ul className="bullets">{plan.ask.map((q) => <li key={q}>{q}</li>)}</ul></section>}
          <details className="card"><summary>The job description</summary><p className="pasted">{plan.posting}</p></details>
          <p><button type="button" className="quiet" onClick={() => setRemoving(true)}>Delete this plan</button></p>
        </aside>
      </div>
      {removing && <Confirm title={`Delete the plan for ${plan.company}?`} text="Your scores and mistakes stay. Only this plan is deleted." action="Delete" onConfirm={() => remove.mutate(id)} onClose={() => setRemoving(false)} />}
    </div>
  );
}
