import { useState } from 'react';
import { DESIGN_MINUTES, DESIGN_STAGES, MOCK_MINUTES, SENIORITIES, SENIORITY_NAMES, type InterviewKind, type Round, type Seniority } from '../../shared/career.ts';
import { formatDay } from '../../shared/dates.ts';
import { NeedsAgent, useAgent } from '../components/AgentTask.tsx';
import { toneOf } from '../components/Result.tsx';
import { Choice, Empty, Inline, PageHead } from '../components/ui.tsx';
import { content, go, plural, useAction, useCall, useKept } from '../lib.ts';

export const levels = SENIORITIES.map((value) => ({ value, label: SENIORITY_NAMES[value] }));
const ROUND_NAMES: Record<Round, string> = { technical: 'Technical', topic: 'One topic', behavioral: 'Behavioral' };
const ROUND_ABOUT: Record<Round, string> = {
  technical: 'Questions from across your role, each about something else.',
  topic: 'The whole round on one subject, for a weak spot.',
  behavioral: 'Real situations: conflict, ownership, failure, trade-offs.',
};
/** What another page wants a round to start with, such as a company plan. */
export interface Wanted { topic?: string; seniority?: Seniority; plan?: number; company?: string }

export function Mock() {
  const { data: settings } = useCall('settings.get');
  const [wanted, setWanted] = useKept<Wanted | null>('mock-for', null);
  const [round, setRound] = useKept<Round>('mock-round', 'technical');
  const [topic, setTopic] = useKept('mock-topic', 'rag');
  const [seniority, setSeniority] = useKept<Seniority>('seniority', wanted?.seniority ?? 'mid');
  const [minutes, setMinutes] = useKept<number>('mock-minutes', 30);
  const start = useAction('interviews.start', (id) => go(`interview/${id}`));
  const agent = useAgent();
  if (!settings) return null;
  const role = content().index.roles.find((r) => r.id === settings.role)!;
  return (
    <div className="page">
      <PageHead title="Mock interviews" detail={`${agent.name} is the interviewer for ${role.title}. It asks follow-ups and scores you at the end.`} />
      <div className="with-side wide-side">
        <form className="card fields" onSubmit={(e) => { e.preventDefault(); start.mutate({ kind: 'mock', round, topic: round === 'topic' ? topic : '', seniority, minutes: minutes as 15, ...(wanted?.plan ? { plan: wanted.plan } : {}) }); }}>
          {wanted?.company && <p className="notice">This round is for {wanted.company}, so the interviewer reads its job description. <button type="button" className="link" onClick={() => setWanted(null)}>Make it a general one</button></p>}
          <div className="kinds" role="radiogroup" aria-label="Kind of round">
            {(Object.keys(ROUND_NAMES) as Round[]).map((r) => <button key={r} type="button" role="radio" aria-checked={r === round} onClick={() => setRound(r)}><b>{ROUND_NAMES[r]}</b><span>{ROUND_ABOUT[r]}</span></button>)}
          </div>
          {round === 'topic' && <label>Topic<select value={topic} onChange={(e) => setTopic(e.target.value)}>{content().index.topics.filter((t) => t.id !== 'behavioral').map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>}
          <div className="form-line">
            <div><span className="label">Level</span><Choice label="Level" value={seniority} options={levels} onChange={setSeniority} /></div>
            <div><span className="label">Length</span><Choice label="Length" value={minutes} options={MOCK_MINUTES.map((m) => ({ value: m, label: `${m} min` }))} onChange={setMinutes} /></div>
          </div>
          <NeedsAgent agent={agent} />
          <div className="actions"><button type="submit" className="primary" disabled={!agent.ready || start.isPending}>Start the interview</button><span className="muted">About {plural(Math.max(2, Math.round(minutes / 7)), 'question')}. The clock stops while {agent.name} thinks.</span></div>
        </form>
        <Rounds kind="mock" />
      </div>
    </div>
  );
}

export function Design() {
  const { data: settings } = useCall('settings.get');
  const { data: problems } = useCall('interviews.designs');
  const [seniority, setSeniority] = useKept<Seniority>('seniority', 'mid');
  const [minutes, setMinutes] = useKept<number>('design-minutes', 45);
  const [source, setSource] = useKept<'surprise' | 'choose' | 'own'>('design-source', 'surprise');
  const [question, setQuestion] = useKept('design-question', '');
  const [own, setOwn] = useState('');
  const start = useAction('interviews.start', (id) => go(`interview/${id}`));
  const agent = useAgent();
  if (!settings || !problems) return null;
  const role = content().index.roles.find((r) => r.id === settings.role)!;
  const chosen = problems.find((p) => p.id === question) ?? problems[0]!;
  return (
    <div className="page">
      <PageHead title="System design" detail="One problem, a drawing board, and an interviewer who keeps you moving." />
      <div className="with-side wide-side">
        <div className="stack">
          <form className="card fields" onSubmit={(e) => { e.preventDefault(); start.mutate({ kind: 'design', round: 'technical', topic: '', seniority, minutes: minutes as 45, ...(source === 'own' ? { own } : source === 'choose' ? { question: chosen.id } : {}) }); }}>
            <div className="form-line">
              <div><span className="label">Level</span><Choice label="Level" value={seniority} options={levels} onChange={setSeniority} /></div>
              <div><span className="label">Length</span><Choice label="Length" value={minutes} options={DESIGN_MINUTES.map((m) => ({ value: m, label: `${m} min` }))} onChange={setMinutes} /></div>
            </div>
            <div><span className="label">Problem</span><Choice label="Problem" value={source} options={[{ value: 'surprise', label: 'Surprise me' }, { value: 'choose', label: 'Choose one' }, { value: 'own', label: 'Write my own' }]} onChange={setSource} /></div>
            {source === 'surprise' && <p className="muted">One you have not had yet, for {role.title}.</p>}
            {source === 'choose' && <label>Problem to solve<select value={chosen.id} onChange={(e) => setQuestion(e.target.value)}>{problems.map((p) => <option key={p.id} value={p.id}>{p.title.replaceAll('`', '')}</option>)}</select></label>}
            {source === 'own' && <label>Your problem<textarea value={own} required placeholder="Design a service that answers questions about a company's contracts for 2,000 employees." onChange={(e) => setOwn(e.target.value)} /></label>}
            <NeedsAgent agent={agent} />
            <div className="actions"><button type="submit" className="primary" disabled={!agent.ready || start.isPending || (source === 'own' && own.trim().length < 15)}>Start the round</button></div>
          </form>
          <section className="card">
            <h2>How the {minutes} minutes are spent</h2>
            <ol className="stages plain">{DESIGN_STAGES.map((s) => <li key={s.id}><b>{s.title}</b><span className="muted">{Math.round(s.share * minutes)} min</span><p>{s.ask}</p></li>)}</ol>
          </section>
        </div>
        <Rounds kind="design" />
      </div>
    </div>
  );
}

function Rounds({ kind }: { kind: InterviewKind }) {
  const { data } = useCall('interviews.list', kind);
  const remove = useAction('interviews.remove');
  return (
    <aside className="card" aria-label="Your rounds">
      <h2>Your rounds</h2>
      {data?.length === 0 && <Empty>Your rounds and their scores appear here. Three scored ones make the readiness bar reliable.</Empty>}
      <ul className="rounds plain">
        {data?.map((r) => (
          <li key={r.id}>
            <a href={`#/interview/${r.id}`}>
              <span className={r.total === null ? 'grade' : `grade ${toneOf(r.total)}`}>{r.total ?? '…'}</span>
              <span><Inline text={r.title} /><small>{SENIORITY_NAMES[r.seniority]}, {formatDay(r.day, { day: 'numeric', month: 'short' })}. {r.status === 'done' ? r.verdict : r.status === 'asked' ? 'Waits for its score' : 'Not finished'}</small></span>
            </a>
            {r.status !== 'done' && <button type="button" className="quiet" aria-label={`Delete ${r.title}`} onClick={() => remove.mutate(r.id)}>Delete</button>}
          </li>
        ))}
      </ul>
    </aside>
  );
}

