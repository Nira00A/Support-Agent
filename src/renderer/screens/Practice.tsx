import { useState } from 'react';
import type { Level, QuestionMeta } from '../../shared/types.ts';
import { QuestionCard } from '../components/QuestionCard.tsx';
import { Choice, Empty, Inline } from '../components/ui.tsx';
import { content, duration, go, LEVELS, plural, useCall } from '../lib.ts';

const VIEWS = [{ value: 'questions', label: 'Questions' }, { value: 'reviews', label: 'Reviews' }, { value: 'exercises', label: 'Exercises' }] as const;
const PAGE = 60;

export function Practice({ view }: { view: string }) {
  const { data: reviews } = useCall('progress.reviews');
  const current = VIEWS.find((v) => v.value === view)?.value ?? 'questions';
  return (
    <div className="page">
      <header className="page-head row">
        <div><h1>Practice</h1><p>{reviews && (reviews.length ? `${plural(reviews.length, 'review')} due today` : 'No reviews due today')}</p></div>
        <Choice label="Practice type" value={current} options={[...VIEWS]} onChange={(v) => go(`practice/${v}`)} />
      </header>
      {current === 'questions' && <Questions />}
      {current === 'reviews' && (reviews?.length ? <QuestionRows list={reviews.map((id) => content().questions.get(id)!)} /> : <Empty>Questions you rate missed or shaky come back here after 1, 3, 7 and 21 days.</Empty>)}
      {current === 'exercises' && <Exercises />}
    </div>
  );
}

function Questions() {
  const { data: strengths } = useCall('progress.strengths');
  const { data: ratings } = useCall('progress.ratings');
  const { data: settings } = useCall('settings.get');
  const [topic, setTopic] = useState('');
  const [level, setLevel] = useState<Level | 0>(0);
  const [fresh, setFresh] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  if (!strengths || !ratings || !settings) return null;
  const topics = [...strengths, { topic: 'scenarios', title: 'Design scenarios', attempts: 0, solid: null }];
  const inPlay = new Set(topics.map((t) => t.topic));
  const list = content().index.questions
    .filter((q) => (topic ? q.topic === topic : inPlay.has(q.topic) && q.topic !== 'scenarios') && (!level || q.level === level) && (!fresh || !(q.id in ratings)))
    .sort((a, b) => a.level - b.level);
  const pick = (next: string) => { setTopic(next); setLimit(PAGE); };

  return (
    <div className="practice">
      <nav className="topics" aria-label="Topics">
        <button type="button" aria-pressed={topic === ''} onClick={() => pick('')}>All my topics</button>
        {topics.map((t) => (
          <button key={t.topic} type="button" aria-pressed={topic === t.topic} onClick={() => pick(t.topic)}>
            <span>{t.title}</span>
            {t.solid !== null && <span className={`strength ${t.solid < 0.5 ? 'weak' : ''}`} title="Solid answers in your last 20">{Math.round(t.solid * 100)}%</span>}
          </button>
        ))}
      </nav>
      <div>
        <div className="filters">
          <Choice label="Level" value={level} options={[{ value: 0, label: 'Any level' }, ...([1, 2, 3, 4] as const).map((l) => ({ value: l, label: LEVELS[l] }))]} onChange={(l) => { setLevel(l as Level | 0); setLimit(PAGE); }} />
          <label className="check"><input type="checkbox" checked={fresh} onChange={(e) => setFresh(e.target.checked)} />Not answered yet</label>
          <span className="count">{plural(list.length, 'question')}</span>
        </div>
        {list.length === 0 ? <Empty>No questions match. Choose another level or topic.</Empty> : <QuestionRows list={list.slice(0, limit)} ratings={ratings} />}
        {list.length > limit && <button type="button" onClick={() => setLimit(limit + PAGE)}>Show {Math.min(PAGE, list.length - limit)} more</button>}
      </div>
    </div>
  );
}

function QuestionRows({ list, ratings = {} }: { list: QuestionMeta[]; ratings?: Record<string, string> }) {
  return (
    <ul className="rows">
      {list.map((q) => <li key={q.id}><a href={`#/question/${q.id}`}><span><Inline text={q.title} /></span>{ratings[q.id] && <span className={`rated ${ratings[q.id]}`}>{ratings[q.id]}</span>}<span className="muted">{LEVELS[q.level]}, {duration(q.minutes)}</span></a></li>)}
    </ul>
  );
}

function Exercises() {
  const { data: passed } = useCall('exercises.passed');
  if (!passed) return null;
  return (
    <>
      <p className="muted">Small Python problems you solve in your own editor. {passed.length} of {content().index.exercises.length} solved.</p>
      <ul className="rows">
        {content().index.exercises.map((e) => <li key={e.id}><a href={`#/exercise/${e.id}`}><span>{e.title}</span>{passed.includes(e.id) && <span className="good">Solved</span>}<span className="muted">{e.difficulty}, {duration(e.minutes)}</span></a></li>)}
      </ul>
    </>
  );
}

export function QuestionScreen({ id }: { id: string }) {
  const { data: today } = useCall('today.get');
  const [rated, setRated] = useState(false);
  const next = today?.items.find((i) => i.kind !== 'lesson' && !i.done && i.id !== id);
  const taught = content().questions.get(id)!.lessons.map((l) => content().lessons.get(l)).filter((l) => l !== undefined);
  return (
    <div className="page narrow">
      <QuestionCard id={id} onRated={() => setRated(true)} />
      {rated && <div className="actions">{next && <a className="button primary" href={`#/question/${next.id}`}>Next in today's plan</a>}<a className="button" href="#/today">Back to Today</a></div>}
      {taught.length > 0 && <p className="hint">Taught in {taught.map((l, i) => <span key={l.id}>{i > 0 && ', '}<a href={`#/lesson/${l.id}`}>{l.title}</a></span>)}</p>}
    </div>
  );
}
