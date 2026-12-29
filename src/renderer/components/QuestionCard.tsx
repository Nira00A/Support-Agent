import { useState } from 'react';
import type { Question, Rating } from '../../shared/types.ts';
import { content, duration, LEVELS, useAction, useCall, useDraft } from '../lib.ts';
import { Markdown } from './Markdown.tsx';
import { Inline } from './ui.tsx';

const RATINGS: { value: Rating; label: string; hint: string }[] = [
  { value: 'missed', label: 'Missed it', hint: 'Comes back tomorrow' },
  { value: 'shaky', label: 'Shaky', hint: 'Comes back tomorrow' },
  { value: 'solid', label: 'Solid', hint: 'Counts towards your strength' },
];

/** Answer first, then compare, then rate. Showing the answer early is possible but never the default. */
export function QuestionCard({ id, onRated, compact = false }: { id: string; onRated?: () => void; compact?: boolean }) {
  const { data: question, error } = useCall('content.question', id);
  const { data: last } = useCall('progress.lastAnswer', id);
  const [text, setText] = useDraft(`answer:${id}`);
  const [shown, setShown] = useState(false);
  const [rated, setRated] = useState<Rating | null>(null);
  const answer = useAction('progress.answer', () => { setText(''); onRated?.(); });
  if (error) return <p className="notice">{error.message}</p>;
  if (!question) return null;

  const rate = (rating: Rating) => { setRated(rating); answer.mutate({ id, rating, text }, { onError: () => setRated(null) }); };
  return (
    <article className="question">
      <header>
        {compact ? <h3><Inline text={question.title} /></h3> : <h1><Inline text={question.title} /></h1>}
        <p className="muted">{LEVELS[question.level]} level, {duration(question.minutes)}, {content().index.topics.find((t) => t.id === question.topic)?.title}</p>
      </header>
      {question.prompt !== question.title && <Markdown text={question.prompt} />}
      {last && !shown && <p className="hint">Last time you rated this {last.rating}.</p>}
      <textarea aria-label="Your answer" value={text} disabled={rated !== null} placeholder="Say it out loud, or write the points you would make." onChange={(e) => setText(e.target.value)} />
      {!shown && <button type="button" className="primary" onClick={() => setShown(true)}>Show the answer</button>}
      {shown && <Answer question={question} />}
      {shown && rated === null && (
        <fieldset className="ratings"><legend>How did your answer compare?</legend>
          {RATINGS.map((r) => <button key={r.value} type="button" className={r.value} title={r.hint} onClick={() => rate(r.value)}>{r.label}</button>)}
        </fieldset>
      )}
      {rated && <p className="hint" role="status">{rated === 'solid' ? 'Rated solid.' : `Rated ${rated}. It comes back tomorrow.`}</p>}
    </article>
  );
}

function Answer({ question }: { question: Question }) {
  return (
    <div className="answer">
      {question.answer.map((part, i) => (question.answer.length === 1 ? <Markdown key={part.title} text={part.body} />
        : <details key={part.title} open={i === 0}><summary>{part.title}</summary><Markdown text={part.body} /></details>))}
    </div>
  );
}
