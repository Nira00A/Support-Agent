import { useState } from 'react';
import type { PlacementResult } from '../../shared/api.ts';
import { localDay } from '../../shared/dates.ts';
import type { Level, Settings } from '../../shared/types.ts';
import { Moon } from '../components/marks.tsx';
import { Choice, Inline } from '../components/ui.tsx';
import { call, content, duration, refresh, toast, useAction, useCall } from '../lib.ts';

const LEVEL_CHOICES: { value: Level; label: string }[] = [{ value: 2, label: 'Medium' }, { value: 3, label: 'Hard' }, { value: 4, label: 'Expert' }];

/** The choices that shape the plan. Setup and Settings share them. */
export function PlanFields({ value, onChange }: { value: Settings; onChange: (changes: Partial<Pick<Settings, 'role' | 'maxLevel' | 'interviewOn' | 'minutesPerDay'>>) => void }) {
  const { roles } = content().index;
  const role = roles.find((r) => r.id === value.role) ?? roles[0]!;
  return (
    <div className="fields">
      <label>Role
        <select value={role.id} onChange={(e) => onChange({ role: e.target.value })}>{roles.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</select>
      </label>
      <p className="hint">{role.summary}</p>
      <div><span className="label">Hardest questions to include</span><Choice label="Hardest questions to include" value={value.maxLevel} options={LEVEL_CHOICES} onChange={(maxLevel) => onChange({ maxLevel })} /></div>
      <label>Interview date, if you have one
        <input type="date" min={localDay()} value={value.interviewOn ?? ''} onChange={(e) => onChange({ interviewOn: e.target.value || null })} />
      </label>
      <label>Study time each day
        <select value={value.minutesPerDay} onChange={(e) => onChange({ minutesPerDay: Number(e.target.value) })}>
          {[...new Set([30, 45, 60, 90, 120, 180, 240, 360, value.minutesPerDay])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{duration(m)}</option>)}
        </select>
      </label>
    </div>
  );
}

export function Setup({ settings }: { settings: Settings }) {
  const [draft, setDraft] = useState(settings);
  const [quiz, setQuiz] = useState(false);
  const finish = async (foundations: string[]) => {
    try {
      const { role, maxLevel, interviewOn, minutesPerDay } = draft;
      await call('settings.update', { role, maxLevel, interviewOn, minutesPerDay, foundations, onboarded: true });
      await call('today.replan');
      location.hash = '#/today';
      await refresh();
    } catch (error) { toast((error as Error).message, 'error'); }
  };

  if (quiz) return <main className="setup"><Placement onDone={(f) => void finish(f)} onBack={() => setQuiz(false)} /></main>;
  return (
    <main className="setup">
      <p className="brand"><Moon size={40} />Cobalt</p>
      <h1>What are you preparing for?</h1>
      <p>Cobalt builds a daily plan from these answers. You can change them later without losing progress.</p>
      <PlanFields value={draft} onChange={(c) => setDraft({ ...draft, ...c })} />
      <h2>Check your foundations</h2>
      <p>A 20-question quiz finds gaps in software engineering, maths, machine learning, deep learning and LLMs. It takes about 10 minutes and adds lessons only where you need them.</p>
      <div className="actions">
        <button type="button" className="primary" onClick={() => setQuiz(true)}>Take the quiz</button>
        <button type="button" onClick={() => void finish([])}>Skip and start</button>
      </div>
    </main>
  );
}

export function Placement({ onDone, onBack }: { onDone: (foundations: string[]) => void; onBack: () => void }) {
  const { data } = useCall('placement.questions');
  const [answers, setAnswers] = useState<(number | null)[]>([]);
  const [result, setResult] = useState<PlacementResult | null>(null);
  const grade = useAction('placement.grade', setResult);
  if (!data) return null;

  if (result) return (
    <section>
      <h1>Your foundations</h1>
      <ul className="rows">{result.areas.map((a) => <li key={a.title}><span>{a.title}</span><span className="count">{a.score} of {a.total}</span></li>)}</ul>
      {result.foundations.length === 0 ? <p>No gaps worth a detour. Your path starts with the role itself.</p> : <><h2>Lessons added to the start of your path</h2><ul className="plain">{result.foundations.map((l) => <li key={l.id}>{l.title}</li>)}</ul></>}
      <div className="actions">
        <button type="button" className="primary" onClick={() => onDone(result.foundations.map((l) => l.id))}>Build my path</button>
        {result.foundations.length > 0 && <button type="button" onClick={() => onDone([])}>Leave them out</button>}
      </div>
    </section>
  );

  const at = answers.length;
  const current = data[at];
  const answer = (choice: number | null) => {
    const next = [...answers, choice];
    setAnswers(next);
    if (next.length === data.length) grade.mutate(next);
  };
  if (!current) return null;
  return (
    <section>
      <p className="muted">{current.area}, question {at + 1} of {data.length}</p>
      <progress value={at} max={data.length} aria-label="Quiz progress" />
      <h1 className="question-title"><Inline text={current.question.question} /></h1>
      <div className="options">{current.question.options.map((o, i) => <button key={`${at}-${o}`} type="button" onClick={() => answer(i)}><Inline text={o} /></button>)}</div>
      <div className="actions">
        <button type="button" onClick={() => answer(null)}>I don't know</button>
        <button type="button" className="quiet" onClick={() => (at ? setAnswers(answers.slice(0, -1)) : onBack())}>Back</button>
      </div>
    </section>
  );
}
