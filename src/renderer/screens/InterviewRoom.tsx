import { useEffect, useRef, useState } from 'react';
import { DESIGN_STAGES, SENIORITY_NAMES, type Interview } from '../../shared/career.ts';
import { Busy, NeedsAgent, useAgent } from '../components/AgentTask.tsx';
import { Markdown } from '../components/LazyMarkdown.tsx';
import { Robot } from '../components/marks.tsx';
import { Result } from '../components/Result.tsx';
import { Confirm, Empty, Inline, PageHead } from '../components/ui.tsx';
import { FlowBoard } from '../components/Workflow.tsx';
import { call, go, plural, saveAll, useAction, useCall, useDraft, useRunning } from '../lib.ts';

const LAST_MINUTES = 3 * 60;

export function InterviewRoom({ id }: { id: number }) {
  const { data, error } = useCall('interviews.get', id);
  if (error) return <div className="page narrow"><PageHead title="Interview" back="mock" /><Empty>{error.message}</Empty></div>;
  if (!data) return null;
  return data.status === 'done' ? <Review round={data} /> : <Room key={id} round={data} />;
}

function Room({ round }: { round: Interview }) {
  const { id } = round;
  const design = round.kind === 'design';
  const agent = useAgent();
  const [text, setText] = useDraft(`interview:${id}`);
  const [leaving, setLeaving] = useState(false);
  const send = useAction('interviews.answer');
  const reply = useAction('interviews.reply');
  const end = useAction('interviews.end');
  const score = useAction('interviews.score');
  const thinking = useRunning('interviews.reply').some((r) => r.input === id);
  const scoring = useRunning('interviews.score').some((r) => r.input === id);
  const yours = round.status === 'running' && !round.waiting && !thinking && !send.isPending;
  const [spent, reset] = useClock(id, yours);
  const left = round.minutes * 60 - round.usedSeconds - spent;
  const answer = async () => {
    if (!text.trim() || !yours) return;
    // The interviewer looks at the board as well, so what was just drawn has to be there.
    if (!await saveAll()) return;
    send.mutate({ id, text, seconds: spent }, { onSuccess: () => { setText(''); reset(); reply.mutate(id); } });
  };
  const back = design ? 'design' : 'mock';

  return (
    <div className={design ? 'page room design' : 'page room'}>
      <PageHead title={<Inline text={round.title} />} back={back} detail={`${SENIORITY_NAMES[round.seniority]}, ${round.minutes} minutes${design ? '' : `, question ${round.questions.length} of ${round.count}`}`}>
        {round.status === 'running' && <Countdown left={left} />}
        {round.status === 'running' && <button type="button" onClick={() => setLeaving(true)}>End round</button>}
      </PageHead>
      {design && <StageLine used={round.usedSeconds + spent} minutes={round.minutes} />}
      <div className="room-parts">
        <section className="talk" aria-label="Conversation">
          <Talk round={round} thinking={thinking} name={agent.name} />
          {round.status === 'running' && !thinking && (round.waiting
            ? <div className="stack"><NeedsAgent agent={agent} /><p className="notice">Your answer is saved, but {agent.name} has not replied. <button type="button" className="link" disabled={!agent.ready} onClick={() => reply.mutate(id)}>Ask for the reply</button></p></div>
            : (
              <form className="say" onSubmit={(e) => { e.preventDefault(); void answer(); }}>
                {left <= 0 && <p className="notice">The time is up. Send what you have, and the round closes.</p>}
                <textarea autoFocus aria-label="Your answer" value={text} placeholder={design ? 'Talk it through as you would out loud. Your drawing is seen too.' : 'Answer as you would out loud. Structure first, then detail.'} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void answer(); } }} />
                <div className="actions"><button type="submit" className="primary" disabled={!text.trim() || !yours}>Send answer</button><span className="muted">Ctrl+Enter. Say "I don't know" to move on.</span></div>
              </form>
            ))}
          {round.status === 'asked' && (scoring
            ? <Busy job="interview">{agent.name} is going through your answers. This can take a minute or two.</Busy>
            : <div className="card finish"><h2>The round is over</h2><p>{agent.name} grades each area from 1 to 5 against the model answers, and Cobalt works out the score.</p><NeedsAgent agent={agent} /><div className="actions"><button type="button" className="primary" disabled={!agent.ready} onClick={() => score.mutate(id)}>Get my score</button><span className="muted">{agent.cost}</span></div></div>)}
        </section>
        {design && <FlowBoard key={id} title="Drawing board" empty="Add a card for each part of the system, then join them in the order a request travels." load={() => call('interviews.board', id)} save={(flow) => call('interviews.saveBoard', { id, ...flow })} />}
      </div>
      {leaving && <Confirm title="End this round?" text="You can still get a score for what you answered so far." action="End round" onConfirm={() => end.mutate(id)} onClose={() => setLeaving(false)} />}
    </div>
  );
}

function Talk({ round, thinking, name }: { round: Interview; thinking: boolean; name: string }) {
  const end = useRef<HTMLDivElement>(null);
  const { turns } = round;
  useEffect(() => { if (turns.length > 1) end.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [turns.length, thinking]);
  return (
    <div className="turns" role="log" aria-label="Interview">
      {turns.map((t, i) => {
        const opens = t.who === 'interviewer' && turns[i - 1]?.question !== t.question;
        return (
          <article key={i} className={`turn ${t.who} ${opens ? 'opens' : ''}`}>
            {opens && round.kind === 'mock' && <h2>Question {t.question + 1}</h2>}
            {t.who === 'interviewer' ? <Markdown text={t.text} /> : <p>{t.text}</p>}
          </article>
        );
      })}
      {thinking && <p className="thinks"><Robot busy /> {name} is thinking about your answer</p>}
      <div ref={end} />
    </div>
  );
}

function Review({ round }: { round: Interview }) {
  const back = round.kind === 'design' ? 'design' : 'mock';
  const { data: board } = useCall('interviews.board', round.id);
  return (
    <div className="page narrow">
      <PageHead title={<Inline text={round.title} />} back={back} detail={`${round.kind === 'design' ? 'System design round' : 'Mock interview'}, ${SENIORITY_NAMES[round.seniority]}, ${Math.max(1, Math.round(round.usedSeconds / 60))} of ${round.minutes} minutes used`}>
        <button type="button" className="primary" onClick={() => go(back)}>Another round</button>
      </PageHead>
      <Result result={round.result!} />
      <section className="stack after">
        <h2>Compare with the model answers</h2>
        <ul className="rows">{round.questions.map((q) => <li key={q.title}>{q.id ? <a href={`#/question/${q.id}`}><span>{q.title}</span><span className="muted">Open the question</span></a> : <span>{q.title}</span>}</li>)}</ul>
        {board && board.cards.length > 0 && <p className="muted">Your drawing had {plural(board.cards.length, 'part')}: {board.cards.map((c) => c.text.split('\n')[0]).filter(Boolean).join(', ')}.</p>}
        <details><summary>The whole conversation</summary><Talk round={round} thinking={false} name="" /></details>
      </section>
    </div>
  );
}

const clockText = (seconds: number) => `${Math.floor(Math.abs(seconds) / 60)}:${String(Math.floor(Math.abs(seconds) % 60)).padStart(2, '0')}`;

export function Countdown({ left }: { left: number }) {
  return <span className={left <= 0 ? 'countdown over' : left < LAST_MINUTES ? 'countdown near' : 'countdown'} role="timer" aria-label={left > 0 ? `${Math.ceil(left / 60)} minutes left` : 'Time is up'}>{left > 0 ? clockText(left) : 'Time is up'}</span>;
}

/** Seconds spent on the answer being written. Kept on this PC, so leaving the page does not win time or lose it. */
function useClock(id: number, running: boolean): [number, () => void] {
  const name = `clock:${id}`;
  const [spent, setSpent] = useState(() => Number(localStorage.getItem(name)) || 0);
  useEffect(() => {
    if (!running) return;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const step = (now - last) / 1000;
      last = now;
      setSpent((s) => { localStorage.setItem(name, String(s + step)); return s + step; });
    }, 1000);
    return () => clearInterval(timer);
  }, [name, running]);
  return [spent, () => { localStorage.removeItem(name); setSpent(0); }];
}

/** Where a design round should be by now. */
function StageLine({ used, minutes }: { used: number; minutes: number }) {
  let from = 0;
  return (
    <ol className="stage-line" aria-label="Parts of the round">
      {DESIGN_STAGES.map((s) => {
        const start = from * minutes * 60;
        from += s.share;
        const filled = Math.max(0, Math.min(1, (used - start) / (s.share * minutes * 60)));
        const here = filled < 1 && used >= start;
        return <li key={s.id} aria-current={here ? 'step' : undefined} style={{ flexGrow: s.share * 100 }} title={s.ask}><span>{s.title}</span><i><b style={{ transform: `scaleX(${filled})` }} /></i></li>;
      })}
    </ol>
  );
}
