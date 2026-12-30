import type { ApplicationStats, ReplyRow } from '../../shared/career.ts';
import { formatDay } from '../../shared/dates.ts';
import { Empty, PageHead } from '../components/ui.tsx';
import { plural, useCall } from '../lib.ts';

/** Below this, one more reply changes the picture completely. */
const ENOUGH = 5;
const share = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);

export function Statistics() {
  const { data } = useCall('applications.stats');
  if (!data) return null;
  if (data.sent === 0) return <div className="page"><PageHead title="Statistics" /><Empty>Nothing to count yet. <a href="#/jobs">Add the applications you sent</a> with their site and resume.</Empty></div>;
  const waited = data.waiting > 0 ? ` ${plural(data.waiting, 'application')} still ${data.waiting === 1 ? 'waits' : 'wait'} for an answer.` : '';
  return (
    <div className="page">
      <PageHead title="Statistics" detail={`${data.replied} of ${plural(data.sent, 'application')} got a reply, ${share(data.replied, data.sent)}%.${waited}`} />
      <div className="stack">
        <div className="pair even">
          <Funnel data={data} />
          <Weeks weeks={data.weeks} />
        </div>
        <Replies title="Replies by site" rows={data.sites} first="Site" />
        <Replies title="Replies by resume" rows={data.resumes} first="Resume" empty="Choose the resume you sent when you edit an application, and this shows which version works." />
        <p className="hint">A reply is any answer from a person, a rejection included. {data.daysToReply !== null && `Half of the replies came within ${plural(data.daysToReply, 'day')}.`}</p>
      </div>
    </div>
  );
}

const Bar = ({ part, tip, thin }: { part: number; tip: string; thin?: boolean }) => <span className={thin ? 'tally thin' : 'tally'} data-tip={tip} tabIndex={0} role="img" aria-label={tip}><i style={{ width: `${part * 100}%` }} /></span>;

function Funnel({ data }: { data: ApplicationStats }) {
  const rows: [string, number][] = [['Sent', data.sent], ['Replied', data.replied], ['Interviews', data.interviews], ['Offers', data.offers]];
  return (
    <section className="card">
      <h2>From sent to offer</h2>
      <ul className="bars plain">{rows.map(([name, n]) => <li key={name}><span>{name}</span><Bar part={n / data.sent} tip={`${name}: ${n} of ${data.sent}, ${share(n, data.sent)}%`} /><b>{n}</b></li>)}</ul>
    </section>
  );
}

function Weeks({ weeks }: { weeks: ApplicationStats['weeks'] }) {
  const most = Math.max(1, ...weeks.map((w) => w.sent));
  const name = (day: string) => formatDay(day, { day: 'numeric', month: 'short' });
  return (
    <section className="card weeks-card">
      <h2>Sent each week</h2>
      <ol className="columns plain">{weeks.map((w) => <li key={w.start} data-tip={`Week of ${name(w.start)}: ${w.sent}`} tabIndex={0} aria-label={`Week of ${name(w.start)}: ${w.sent} sent`}><b>{w.sent === most ? w.sent : ''}</b><i style={{ height: `${(w.sent / most) * 100}%` }} /></li>)}</ol>
      <p className="axis"><span>{weeks[0] && name(weeks[0].start)}</span><span>This week</span></p>
    </section>
  );
}

function Replies({ title, rows, first, empty }: { title: string; rows: ReplyRow[]; first: string; empty?: string }) {
  const sorted = [...rows].filter((r) => r.sent > 0).sort((a, b) => Number(b.sent >= ENOUGH) - Number(a.sent >= ENOUGH) || b.replied / b.sent - a.replied / a.sent || b.sent - a.sent);
  return (
    <section className="card">
      <h2>{title}</h2>
      {sorted.length === 0 ? <p className="muted">{empty ?? 'Nothing sent yet.'}</p> : (
        <table className="replies">
          <thead><tr><th>{first}</th><th>Got a reply</th><th>Sent</th><th>Replies</th><th>Interviews</th><th>Offers</th></tr></thead>
          <tbody>{sorted.map((r) => (
            <tr key={r.id}><th scope="row">{r.name}</th><td><Bar part={r.replied / r.sent} thin tip={`${r.name}: ${r.replied} of ${r.sent} replied`} /><b>{share(r.replied, r.sent)}%</b>{r.sent < ENOUGH && <small className="muted">too few to judge</small>}</td><td>{r.sent}</td><td>{r.replied}</td><td>{r.interviews}</td><td>{r.offers}</td></tr>
          ))}</tbody>
        </table>
      )}
    </section>
  );
}
