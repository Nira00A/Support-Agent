import { formatDay } from '../../shared/dates.ts';
import type { Forecast, PlanItem, TodayView } from '../../shared/types.ts';
import { DailyBanner } from '../components/DailyBanner.tsx';
import { Icon } from '../components/marks.tsx';
import { SideColumn } from '../components/SideColumn.tsx';
import { Empty, Inline, Meter, PageHead } from '../components/ui.tsx';
import { duration, LEVELS, plural, toast, useAction, useCall } from '../lib.ts';

const LINKS: Record<PlanItem['kind'], string> = { lesson: 'lesson', review: 'question', question: 'question', daily: 'question', leetcode: 'leetcode', 'leetcode-review': 'leetcode' };
const KINDS: Record<PlanItem['kind'], string> = { lesson: 'Lesson', review: 'Review', question: 'Question', daily: 'Daily', leetcode: 'LeetCode', 'leetcode-review': 'LeetCode review' };

export function Today() {
  const { data, error } = useCall('today.get');
  const tick = useAction('today.tick');
  const replan = useAction('today.replan', () => toast('Plan rebuilt'));
  if (error) throw error;
  if (!data) return null;
  const items = data.items.filter((i) => i.kind !== 'daily');
  const left = data.items.filter((i) => !i.done);

  return (
    <div className="page">
      <PageHead title="Today" detail={headline(data)} />
      <div className="with-side">
        <div className="stack">
          <DailyBanner hideable={false} />
          <section className="card">
            <header className="section-head">
              <h2>Plan</h2>
              <span className="muted">{left.length === 0 ? 'All done' : `${duration(left.reduce((n, i) => n + i.minutes, 0))} left`}</span>
              <button type="button" className="quiet" onClick={() => replan.mutate(undefined)}>Rebuild</button>
            </header>
            {items.length === 0 && <Empty>Nothing is planned. Everything on your path is finished.</Empty>}
            <ul className="plan">
              {items.map((item) => (
                <li key={item.kind + item.id} className={item.done ? 'done' : undefined}>
                  <input type="checkbox" checked={item.done} disabled={item.kind !== 'lesson'} aria-label={`${item.title} done`}
                    title={item.kind === 'lesson' ? "Tick when you finish today's share" : 'Ticks itself once you answer'} onChange={(e) => tick.mutate({ id: item.id, done: e.target.checked })} />
                  <a href={`#/${LINKS[item.kind]}/${item.id}`}><span><Inline text={item.title} /></span><span className="muted">{KINDS[item.kind]}, {duration(item.minutes)}</span></a>
                </li>
              ))}
            </ul>
            <Outlook forecast={data.forecast} daysLeft={data.daysLeft} />
          </section>
          <div className="pair"><Deadline /><NewsCard /></div>
          {data.nextSteps.length > 0 && (
            <section className="card">
              <header className="section-head"><h2>Job next steps</h2></header>
              <ul className="rows">{data.nextSteps.map((s) => <li key={s.id}><a href={`#/jobs/${s.id}`}><span><strong>{s.company}</strong> {s.text}</span><span className={s.overdue ? 'late' : 'muted'}>{s.overdue ? `Was due ${formatDay(s.day)}` : formatDay(s.day)}</span></a></li>)}</ul>
            </section>
          )}
        </div>
        <SideColumn />
      </div>
    </div>
  );
}

function headline({ day, daysLeft, streak }: TodayView): string {
  const date = formatDay(day, { weekday: 'long', day: 'numeric', month: 'long' });
  const interview = daysLeft === null || daysLeft < 0 ? '' : daysLeft === 0 ? ', your interview day' : `, ${plural(daysLeft, 'day')} to your interview`;
  return `${date}${interview}. ${streak > 0 ? `You have studied ${plural(streak, 'day')} in a row.` : 'Finish one thing to start a streak.'}`;
}

function Deadline() {
  const { data } = useCall('hackathons.list');
  const { data: today } = useCall('today.get');
  const next = data?.find((h) => h.joined && today && h.endsOn >= today.day);
  if (!next || !today) return <a className="card link-card" href="#/hackathons"><small>Hackathons</small><b>{data?.length ? `${data.length} open now` : 'Find one to join'}</b><span className="muted">The ones you join appear here with their deadline.</span></a>;
  const days = Math.round((Date.parse(next.endsOn) - Date.parse(today.day)) / 86_400_000);
  const done = next.steps.filter((s) => s.done).length;
  return <a className="card link-card" href={`#/hackathons/${next.id}`}><small>Next deadline</small><b>{next.title}</b><span className={days <= 3 ? 'late' : 'muted'}>{days === 0 ? 'Ends today' : `${plural(days, 'day')} left`}, {done} of {plural(next.steps.length, 'step')} done</span><Meter value={next.steps.length ? done / next.steps.length : 0} color="blue" /></a>;
}

function NewsCard() {
  const { data } = useCall('news.state');
  const latest = data?.days[0];
  return (
    <a className="card link-card" href="#/news"><small>News</small><b>{latest ? `${plural(latest.count, 'story', 'stories')} from ${formatDay(latest.day, { day: 'numeric', month: 'long' })}` : data?.running ? 'Fetching the first edition' : 'No edition yet'}</b>
      <span className="muted">{data?.running ? <><Icon name="refresh" size={13} /> Updating</> : data?.nextAt ? `Next update after ${new Date(data.nextAt).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : 'Updates once every 24 hours.'}</span></a>
  );
}

function Outlook({ forecast: f, daysLeft }: { forecast: Forecast; daysLeft: number | null }) {
  if (f.remainingMinutes === 0) return null;
  const finish = formatDay(f.finishDay, { day: 'numeric', month: 'long', year: 'numeric' });
  if (daysLeft === null) return <p className="hint">{duration(f.remainingMinutes)} of work remains. At this pace you finish on {finish}.</p>;
  if (daysLeft < 0) return <p className="hint">Your interview date has passed. <a href="#/settings">Set the next one</a>, or carry on: {duration(f.remainingMinutes)} remains.</p>;
  if (f.overMinutes === 0) return <p className="hint">On track. {duration(f.remainingMinutes)} remains, and you finish on {finish}.</p>;
  const dropped = [...f.dropped.map((d) => `${d.count} ${LEVELS[d.level].toLowerCase()} questions`), ...(f.droppedLeetcode ? [plural(f.droppedLeetcode, 'LeetCode problem')] : [])].join(' and ');
  return (
    <p className="notice">
      The full plan needs {duration(f.overMinutes)} more than you have. {dropped && `It now leaves out ${dropped}. `}
      {f.shortMinutes > 0 && `That is still ${duration(f.shortMinutes)} short. `}<a href="#/settings">Change the date or daily time</a>.
    </p>
  );
}
