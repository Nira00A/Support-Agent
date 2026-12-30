import { formatDay } from '../../shared/dates.ts';
import type { Forecast, PlanItem, TodayView } from '../../shared/types.ts';
import { PathSelect } from '../components/MyPaths.tsx';
import { DailyBanner } from '../components/DailyBanner.tsx';
import { Icon } from '../components/marks.tsx';
import { SideColumn } from '../components/SideColumn.tsx';
import { Empty, Inline, Meter, PageHead } from '../components/ui.tsx';
import { content, duration, plural, toast, useAction, useCall } from '../lib.ts';

const LINKS: Record<PlanItem['kind'], string> = { lesson: 'lesson', review: 'question', question: 'question', daily: 'question', leetcode: 'leetcode', 'leetcode-review': 'leetcode' };
const KINDS: Record<PlanItem['kind'], string> = { lesson: 'Lesson', review: 'Review', question: 'Question', daily: 'Daily', leetcode: 'LeetCode', 'leetcode-review': 'LeetCode review' };

const GROUPS: [string, PlanItem['kind'][]][] = [['Learn', ['lesson']], ['Solve', ['leetcode', 'leetcode-review']], ['Answer', ['review', 'question']]];

export function Today() {
  const { data, error } = useCall('today.get');
  const tick = useAction('today.tick');
  const replan = useAction('today.replan', () => toast('Plan rebuilt'));
  const { data: settings } = useCall('settings.get');
  if (error) throw error;
  if (!data || !settings) return null;
  const role = content().index.roles.find((r) => r.id === settings.role)!;
  const items = data.items.filter((i) => i.kind !== 'daily');
  const left = data.items.filter((i) => !i.done);

  return (
    <div className="page">
      <PageHead title="Today" detail={headline(data)}><label className="path-select">Path <PathSelect settings={settings} /></label></PageHead>
      <div className="with-side">
        <div className="stack">
          <Next data={data} />
          <DailyBanner hideable={false} />
          <section className="card">
            <header className="section-head">
              <h2>Plan</h2>
              <span className="muted">{left.length === 0 ? 'All done' : `${duration(left.reduce((n, i) => n + i.minutes, 0))} left`}</span>
              <button type="button" className="quiet" onClick={() => replan.mutate(undefined)}>Rebuild</button>
            </header>
            <Meter value={items.length ? items.filter((i) => i.done).length / items.length : 1} color="green" label="Today's plan" />
            {items.length === 0 && <Empty>Nothing is planned. Everything is finished.</Empty>}
            {GROUPS.map(([name, kinds]) => {
              const group = items.filter((i) => kinds.includes(i.kind));
              return group.length > 0 && <div key={name} className="plan-group"><h3>{name}</h3><ul className="plan">{group.map((item) => (
                <li key={item.kind + item.id} className={item.done ? 'done' : undefined}>
                  <input type="checkbox" checked={item.done} disabled={item.kind !== 'lesson'} aria-label={`${item.title} done`}
                    title={item.kind === 'lesson' ? "Tick when you finish today's share" : 'Ticks itself once you answer'} onChange={(e) => tick.mutate({ id: item.id, done: e.target.checked })} />
                  <a href={`#/${LINKS[item.kind]}/${item.id}`}><span><Inline text={item.title} /></span><span className="muted">{item.kind === 'lesson' && item.core ? `Core for ${role.title}` : KINDS[item.kind]}, {duration(item.minutes)}</span></a>
                </li>
              ))}</ul></div>;
            })}
            <Journey place={data.place} />
            <Outlook forecast={data.forecast} daysLeft={data.daysLeft} />
            <p className="hint">Each day has the next lesson from the start of your path and one from the core of the role. <a href="#/roadmap">See the whole path</a>.</p>
          </section>
          <div className="trio"><Weak count={data.weakPoints} /><ReadyCard role={role.id} title={role.title} /><Share done={items.some((i) => i.done)} /></div>
          <div className="pair even"><Deadline /><NewsCard /></div>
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

/** The one thing to open now, so the day starts without choosing. */
function Next({ data }: { data: TodayView }) {
  const order: PlanItem['kind'][] = ['lesson', 'review', 'leetcode-review', 'leetcode', 'question', 'daily'];
  const item = data.items.filter((i) => !i.done).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))[0];
  if (!item && data.items.length === 0) return null;
  if (!item) return <section className="next-up all-done" aria-label="Next"><div><small>Done for today</small><h2>Every part of the plan is finished</h2><p>Use what is left of the day for a mock interview, or rest.</p></div><a className="button" href="#/mock">Mock interview</a></section>;
  const summary = item.kind === 'lesson' ? content().lessons.get(item.id)?.summary : undefined;
  return (
    <section className="next-up" aria-label="Next">
      <div><small>{data.items.some((i) => i.done) ? 'Up next' : 'Start here'}, {duration(item.minutes)}</small><h2><Inline text={item.title} /></h2>{summary && <p><Inline text={summary} /></p>}</div>
      <a className="button primary" href={`#/${LINKS[item.kind]}/${item.id}`}>{item.kind === 'lesson' ? 'Open lesson' : item.kind.startsWith('leetcode') ? 'Open problem' : 'Answer it'}</a>
    </section>
  );
}

const Weak = ({ count }: { count: number }) => <a className="card link-card" href="#/mistakes"><small>Mistakes</small><b>{count ? `${plural(count, 'weak point')} to go over` : 'Nothing to go over'}</b><span className="muted">{count ? 'Say each one from memory first.' : 'What goes wrong comes back here.'}</span></a>;

function ReadyCard({ role, title }: { role: string; title: string }) {
  const { data } = useCall('readiness.get', role);
  const mid = data?.find((r) => r.seniority === 'mid');
  return <a className="card link-card" href="#/readiness"><small>Readiness</small><b>{mid ? `${mid.score} of 100 for mid-level` : 'Counting'}</b><span className="muted">{title}</span><Meter value={(mid?.score ?? 0) / 100} label="Readiness" /></a>;
}

const Share = ({ done }: { done: boolean }) => <a className="card link-card" href="#/posts"><small>LinkedIn</small><b>{done ? 'Share what you learned today' : 'Share something you learned'}</b><span className="muted">Text and picture written for you.</span></a>;

/** The path as one line, a piece for each group of lessons, as wide as the group is long. */
function Journey({ place }: { place: TodayView['place'] }) {
  const at = place.findIndex((p) => p.done < p.total);
  const done = place.reduce((n, p) => n + p.done, 0);
  const here = place[at];
  return (
    <div className="journey">
      <p><span>{here ? <><b>{here.title}</b> <span className="muted">{here.done} of {here.total} lessons</span></> : <b>You finished this path</b>}</span><span className="muted">{done} of {place.reduce((n, p) => n + p.total, 0)} in all</span></p>
      <div aria-hidden="true">{place.map((p, i) => <i key={p.title} title={`${p.title}: ${p.done} of ${p.total}`} className={i === at ? 'here' : undefined} style={{ flexGrow: p.total }}><b style={{ transform: `scaleX(${p.done / p.total})` }} /></i>)}</div>
      {here && place[at + 1] && <p className="hint">Then {place.slice(at + 1, at + 4).map((p) => p.title).join(', ')}{at + 4 < place.length ? ` and on to ${place.at(-1)!.title}` : ''}.</p>}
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
  return <p className="notice">The whole path needs {duration(f.overMinutes)} more than you have before your interview. The core lessons come up every day, so you reach those first. <a href="#/settings">Change the date or daily time</a>.</p>;
}
