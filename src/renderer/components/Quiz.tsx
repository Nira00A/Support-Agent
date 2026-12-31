import { useState } from 'react';
import type { QuizQuestion, QuizResult } from '../../shared/types.ts';
import { Inline, StarButton } from './ui.tsx';
import { useAction } from '../lib.ts';

export function Quiz({ lessonId, quiz, best }: { lessonId: string; quiz: QuizQuestion[]; best: { score: number; total: number } | null }) {
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [result, setResult] = useState<QuizResult | null>(null);
  const submit = useAction('progress.quiz', setResult);
  const ready = Object.keys(answers).length === quiz.length;
  const again = () => { setAnswers({}); setResult(null); };

  return (
    <form className="quiz" onSubmit={(e) => { e.preventDefault(); submit.mutate({ id: lessonId, answers: quiz.map((_, i) => answers[i]!) }); }}>
      <p className="muted">{best ? `Best score: ${best.score} of ${best.total}. ` : ''}You need {Math.ceil(quiz.length * 0.8)} of {quiz.length} to earn the star.</p>
      <ol>
        {quiz.map((q, i) => (
          <li key={i}>
            <fieldset disabled={result !== null}>
              <legend><span><span className="count">{i + 1}.</span> <Inline text={q.question} /></span><StarButton kind="quiz" id={`${lessonId}#${i + 1}`} quiet /></legend>
              {q.options.map((option, n) => {
                const state = result && (n === q.correct ? 'right' : n === answers[i] ? 'wrong' : '');
                return <label key={n} className={state || undefined}><input type="radio" name={`q${i}`} checked={answers[i] === n} onChange={() => setAnswers({ ...answers, [i]: n })} /><span><Inline text={option} /></span>{state && <span className="mark">{state === 'right' ? 'Correct' : 'Your answer'}</span>}</label>;
              })}
            </fieldset>
            {result && q.explanation && <p className="hint"><Inline text={q.explanation} /></p>}
          </li>
        ))}
      </ol>
      {result
        ? <div className="actions"><p role="status" className={result.passed ? 'good' : 'late'}>{result.score} of {result.total}. {result.passed ? 'Star earned.' : 'Not yet. Read the explanations and try again.'}</p><button type="button" onClick={again}>Take it again</button></div>
        : <button type="submit" className="primary" disabled={!ready || submit.isPending}>{ready ? 'Check answers' : `${quiz.length - Object.keys(answers).length} left to answer`}</button>}
    </form>
  );
}
