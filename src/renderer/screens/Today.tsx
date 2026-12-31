import { daysBetween, formatDay } from '../../shared/dates.ts';
import type { Forecast, PlanItem, StackItem, TodayView } from '../../shared/types.ts';
import { PathSelect } from '../components/MyPaths.tsx';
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
          <section className="card">
            <header className="section-head">
              <h2>Plan</h2>
              <span className="muted">{left.length === 0 ? 'All done' : `${duration(left.reduce((n, i) => n + i.minutes, 0))} left`}</span>
              <button type="button" className="quiet" onClick={() => replan.mutate(undefined)}>Rebuild</button>
            </header>
            <Meter value={items.length ? items.filter((i) => i.done).length / items.length : 1} color="green" label="Today's plan" />
            <Again items={data.again} />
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
            <DailyLine item={data.items.find((i) => i.kind === 'daily')} />
            <Journey place={data.place} />
            <Outlook forecast={data.forecast} daysLeft={data.daysLeft} />
          </section>
          <Coming data={data} />
        </div>
        <SideColumn page="today" />
      </div>
    </div>
  );
}

/** The one thing to open now, so the day starts without choosing. */
function Next({ data }: { data: TodayView }) {
  const order: PlanItem['kind'][] = ['lesson', 'review', 'leetcode-review', 'leetcode', 'question', 'daily'];
  const item = data.items.filter((i) => !i.done).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))[0];
  if (!item && data.items.length === 0) return null;
  if (!item) return <section className="next-up all-done" aria-label="Next"><div><small>Done for today</small><h2>Every part of the plan is finished</h2><p>Use what is left of the day for a mock interview, tell people what you learned, or rest.</p></div><a className="button" href="#/posts">Write a post</a><a className="button" href="#/mock">Mock interview</a></section>;
  const summary = item.kind === 'lesson' ? content().lessons.get(item.id)?.summary : undefined;
  return (
    <section className="next-up" aria-label="Next">
      <div><small>{data.items.some((i) => i.done) ? 'Up next' : 'Start here'}, {duration(item.minutes)}</small><h2><Inline text={item.title} /></h2>{summary && <p><Inline text={summary} /></p>}</div>
      <a className="button primary" href={`#/${LINKS[item.kind]}/${item.id}`}>{item.kind === 'lesson' ? 'Open lesson' : item.kind.startsWith('leetcode') ? 'Open problem' : 'Answer it'}</a>
    </section>
  );
}

/** What was starred a few days ago and is due now. Ticking one off takes its star away. */
function Again({ items }: { items: StackItem[] }) {
  const set = useAction('stars.set', () => toast('Done. The star is removed.'));
  if (items.length === 0) return null;
  return (
    <div className="plan-group"><h3>Do again</h3><ul className="plan">{items.slice(0, 5).map((i) => (
      <li key={i.kind + i.ref}>
        <input type="checkbox" checked={false} aria-label={`${i.title} done again`} title="Tick it once you have done it again" onChange={() => set.mutate({ kind: i.kind, ref: i.ref, on: false })} />
        <a href={`#/${i.route}`}><span><Inline text={i.title} /></span><span className="muted">Starred {formatDay(i.addedOn, { day: 'numeric', month: 'short' })}</span></a>
      </li>
    ))}</ul>{items.length > 5 && <p className="hint"><a href="#/mistakes/again">{items.length - 5} more</a></p>}</div>
  );
}

function DailyLine({ item }: { item: TodayView['items'][number] | undefined }) {
  if (!item) return null;
  return (
    <div className="plan-group"><h3>Daily question</h3><ul className="plan">
      <li className={item.done ? 'done' : undefined}><input type="checkbox" checked={item.done} disabled aria-label={`${item.title} done`} title="Ticks itself once you answer" /><a href={`#/question/${item.id}`}><span><Inline text={item.title} /></span><span className="muted">{duration(item.minutes)}</span></a></li>
    </ul></div>
  );
}

/** Hackathon deadlines and job steps in one list, the soonest first. Nothing when there are none. */
function Coming({ data }: { data: TodayView }) {
  const rows = [
    ...data.deadlines.map((d) => ({ key: `h${d.id}`, href: `#/hackathons/${d.id}`, what: d.title, about: 'Hackathon', left: d.daysLeft })),
    ...data.nextSteps.map((s) => ({ key: `j${s.id}`, href: `#/jobs/${s.id}`, what: s.company, about: s.text || 'Next step', left: daysBetween(data.day, s.day) })),
  ].sort((a, b) => a.left - b.left);
  if (rows.length === 0) return null;
  const when = (left: number) => (left < 0 ? `Was due ${plural(-left, 'day')} ago` : left === 0 ? 'Today' : left === 1 ? 'Tomorrow' : `In ${left} days`);
  return (
    <section className="card">
      <header className="section-head"><h2>Coming up</h2><a href="#/calendar">Calendar</a></header>
      <ul className="rows">{rows.map((r) => <li key={r.key}><a href={r.href}><span><strong>{r.what}</strong> <span className="muted">{r.about}</span></span><span className={r.left < 2 ? 'late' : 'muted'}>{when(r.left)}</span></a></li>)}</ul>
    </section>
  );
}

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

function Outlook({ forecast: f, daysLeft }: { forecast: Forecast; daysLeft: number | null }) {
  if (f.remainingMinutes === 0) return null;
  const finish = formatDay(f.finishDay, { day: 'numeric', month: 'long', year: 'numeric' });
  if (daysLeft === null) return <p className="hint">{duration(f.remainingMinutes)} of work remains. At this pace you finish on {finish}.</p>;
  if (daysLeft < 0) return <p className="hint">Your interview date has passed. <a href="#/settings">Set the next one</a>, or carry on: {duration(f.remainingMinutes)} remains.</p>;
  if (f.overMinutes === 0) return <p className="hint">On track. {duration(f.remainingMinutes)} remains, and you finish on {finish}.</p>;
  return <p className="notice">The whole path needs {duration(f.overMinutes)} more than you have before your interview. The core lessons come up every day, so you reach those first. <a href="#/settings">Change the date or daily time</a>.</p>;
}
