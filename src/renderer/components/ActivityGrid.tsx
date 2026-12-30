import { useState } from 'react';
import { addDays, formatDay, weekday, type Day } from '../../shared/dates.ts';
import { shade } from '../../shared/scoring.ts';
import { plural, useCall } from '../lib.ts';
import { Dialog, Empty } from './ui.tsx';
import { Markdown } from './LazyMarkdown.tsx';

const WEEKS = 53;
const NAMES = {
  'lesson-read': 'Read', 'lesson-completed': 'Completed level', 'quiz-passed': 'Passed', 'question-answered': 'Answered', 'daily-question': 'Question of the day',
  'daily-log': 'Wrote', 'exercise-passed': 'Solved exercise', 'application-sent': 'Applied to',
  'note-written': 'Wrote a note:', 'leetcode-solved': 'LeetCode:', 'leetcode-reviewed': 'Reviewed LeetCode:', 'video-watched': 'Watched', 'hackathon-step': 'Hackathon:', 'interview-done': 'Interview:', 'take-home-done': 'Handed in', 'milestone-done': 'Milestone:', 'mistake-fixed': 'Fixed', 'post-shared': 'Shared',
} as const;

export function ActivityGrid({ today }: { today: Day }) {
  const start = addDays(today, -weekday(today) - (WEEKS - 1) * 7);
  const { data = [] } = useCall('activity.range', { from: start, to: today });
  const [open, setOpen] = useState<Day | null>(null);
  const points = new Map((data ?? []).map((d) => [d.day, d.points]));
  const weeks = Array.from({ length: WEEKS }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d)).filter((d) => d <= today));

  const move = (event: React.KeyboardEvent, day: Day) => {
    const step = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    document.querySelector<HTMLButtonElement>(`[data-day="${addDays(day, step)}"]`)?.focus();
  };

  return (
    <section className="grid-band" aria-label="Activity in the last year">
      <div className="grid-months" aria-hidden="true">
        {weeks.map((week, i) => (week[0]!.slice(5, 7) !== weeks[i - 1]?.[0]?.slice(5, 7) && i > 0 && i < WEEKS - 1
          ? <span key={week[0]} style={{ left: `${(i / WEEKS) * 100}%` }}>{formatDay(week[0]!, { month: 'short' })}</span> : null))}
      </div>
      <div className="grid-weeks">
        {weeks.map((week, i) => (
          <div key={week[0]} style={{ '--n': i } as React.CSSProperties}>
            {week.map((day) => {
              const n = points.get(day) ?? 0;
              const label = `${formatDay(day, { day: 'numeric', month: 'long', year: 'numeric' })}: ${n ? plural(n, 'point') : 'nothing logged'}`;
              return <button key={day} type="button" data-day={day} className={`shade-${shade(n)}`} title={label} aria-label={label} tabIndex={day === today ? 0 : -1} onKeyDown={(e) => move(e, day)} onClick={() => setOpen(day)} />;
            })}
          </div>
        ))}
      </div>
      {open && <DayDialog day={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

export function DayDialog({ day, onClose }: { day: Day; onClose: () => void }) {
  const { data } = useCall('activity.day', day);
  return (
    <Dialog title={formatDay(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} onClose={onClose}>
      {data && data.events.length === 0 && !data.log && <Empty>Nothing was logged on this day.</Empty>}
      {data && data.events.length > 0 && <ul className="plain">{data.events.map((e) => <li key={`${e.kind}${e.ref}`}><span className="muted">{NAMES[e.kind]}</span> {e.title}</li>)}</ul>}
      {data?.log && <Markdown text={data.log} />}
    </Dialog>
  );
}
