import { useState } from 'react';
import { formatDay, type Day } from '../../shared/dates.ts';
import type { Forecast, TodayView } from '../../shared/types.ts';
import { ActivityGrid } from '../components/ActivityGrid.tsx';
import { Empty, Inline } from '../components/ui.tsx';
import { call, duration, LEVELS, plural, toast, useAction, useAutosave, useCall } from '../lib.ts';

const LINKS = { lesson: 'lesson', review: 'question', question: 'question', daily: 'question' } as const;
const KINDS = { lesson: 'Lesson', review: 'Review', question: 'Question', daily: 'Daily' } as const;

export function Today() {
  const { data, error } = useCall('today.get');
  const tick = useAction('today.tick');
  const replan = useAction('today.replan', () => toast('Plan rebuilt'));
  if (error) throw error;
  if (!data) return null;
  const left = data.items.filter((i) => !i.done);

  return (
    <div className="page today">
      <header className="page-head">
        <h1>{formatDay(data.day, { weekday: 'long', day: 'numeric', month: 'long' })}</h1>
        <p>{headline(data)}</p>
      </header>
      <ActivityGrid today={data.day} />
      <div className="columns">
        <section>
          <header className="section-head">
            <h2>Plan</h2>
            <span className="muted">{left.length === 0 ? 'All done' : `${duration(left.reduce((n, i) => n + i.minutes, 0))} left`}</span>
            <button type="button" className="quiet" onClick={() => replan.mutate(undefined)}>Rebuild</button>
          </header>
          {data.items.length === 0 && <Empty>Nothing is planned. Everything on your path is finished.</Empty>}
          <ul className="plan">
            {data.items.map((item) => (
              <li key={item.kind + item.id} className={item.done ? 'done' : undefined}>
                <input type="checkbox" checked={item.done} disabled={item.kind !== 'lesson'} aria-label={`${item.title} done`}
                  title={item.kind === 'lesson' ? "Tick when you finish today's share" : 'Ticks itself once you answer'} onChange={(e) => tick.mutate({ id: item.id, done: e.target.checked })} />
                <a href={`#/${LINKS[item.kind]}/${item.id}`}><span className="kind">{KINDS[item.kind]}</span><span><Inline text={item.title} /></span><span className="count">{duration(item.minutes)}</span></a>
              </li>
            ))}
          </ul>
          <Outlook forecast={data.forecast} daysLeft={data.daysLeft} />
        </section>
        <div>
          {data.nextSteps.length > 0 && (
            <section>
              <header className="section-head"><h2>Next steps</h2></header>
              <ul className="steps">
                {data.nextSteps.map((s) => <li key={s.id}><a href={`#/applications/${s.id}`}><strong>{s.company}</strong><span>{s.text}</span><span className={s.overdue ? 'late' : 'muted'}>{s.overdue ? `Was due ${formatDay(s.day)}` : formatDay(s.day)}</span></a></li>)}
              </ul>
            </section>
          )}
          <DailyLog key={data.day} day={data.day} saved={data.log} />
        </div>
      </div>
    </div>
  );
}

function headline({ daysLeft, streak }: TodayView): string {
  const run = streak > 0 ? `Your streak is ${plural(streak, 'day')}.` : 'Finish one thing to start a streak.';
  if (daysLeft === null || daysLeft < 0) return run;
  if (daysLeft === 0) return `Your interview is today. ${run}`;
  return `${plural(daysLeft, 'day')} to your interview. ${run}`;
}

function Outlook({ forecast: f, daysLeft }: { forecast: Forecast; daysLeft: number | null }) {
  if (f.remainingMinutes === 0) return null;
  const finish = formatDay(f.finishDay, { day: 'numeric', month: 'long', year: 'numeric' });
  if (daysLeft === null) return <p className="hint">{duration(f.remainingMinutes)} of work remains. At this pace you finish on {finish}.</p>;
  if (daysLeft < 0) return <p className="hint">Your interview date has passed. <a href="#/settings">Set the next one</a>, or carry on: {duration(f.remainingMinutes)} remains.</p>;
  if (f.overMinutes === 0) return <p className="hint">On track. {duration(f.remainingMinutes)} remains, and you finish on {finish}.</p>;
  const dropped = f.dropped.map((d) => `${d.count} ${LEVELS[d.level].toLowerCase()} questions`).join(' and ');
  return (
    <p className="notice">
      The full plan needs {duration(f.overMinutes)} more than you have. {dropped && `It now leaves out ${dropped}. `}
      {f.shortMinutes > 0 && `That is still ${duration(f.shortMinutes)} short. `}<a href="#/settings">Change the date or daily time</a>.
    </p>
  );
}

function DailyLog({ day, saved }: { day: Day; saved: string }) {
  const [text, setText] = useState(saved);
  const { status, save } = useAutosave(text, 'Your log', (value) => call('today.writeLog', { day, text: value }));

  return (
    <section>
      <header className="section-head"><h2>Daily log</h2><span className="muted" role="status">{text && status}</span></header>
      <textarea className="log" aria-label="Daily log" value={text} placeholder="What did you learn today? What is still unclear?" onBlur={() => void save()} onChange={(e) => setText(e.target.value)} />
    </section>
  );
}
