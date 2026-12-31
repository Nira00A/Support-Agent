import { useState } from 'react';
import type { Question, Rating } from '../../shared/types.ts';
import { content, duration, ORIGINS, toast, useAction, useCall, useDraft } from '../lib.ts';
import { Markdown } from './LazyMarkdown.tsx';
import { Inline, Pill, StarButton } from './ui.tsx';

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
        {compact && <div className="title-line"><h3><a href={`#/question/${id}`}><Inline text={question.title} /></a></h3><StarButton kind="question" id={id} quiet /></div>}
        <p className="facts"><Pill level={question.level} /><span>{content().index.topics.find((t) => t.id === question.topic)?.title}</span><span>{duration(question.minutes)}</span><span>{ORIGINS[question.origin]}</span></p>
      </header>
      {question.prompt !== question.title && <Markdown text={question.prompt} />}
      {last && !shown && <p className="hint">Last time you rated this {last.rating}.</p>}
      {question.coding && <Editor id={id} />}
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

/** Problems an agent wrote to be solved in the editor. Its tests are code, so the owner reads them first. */
function Editor({ id }: { id: string }) {
  const { data: passed } = useCall('exercises.passed');
  const open = useAction('exercises.open', ({ editor, dir }) => toast(editor ? `Opened in ${editor}: ${dir}` : `No editor found, so the folder was opened: ${dir}`));
  return (
    <div className="editor-line">
      <div className="actions"><button type="button" onClick={() => open.mutate(id)}>Open in editor</button>{passed?.includes(id) && <span className="good">Solved</span>}</div>
      <p className="hint">Write your code in <code>submission.py</code>. Read <code>tests.py</code>, which AI wrote, then run <code>python check.py</code> in the same folder.</p>
    </div>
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
