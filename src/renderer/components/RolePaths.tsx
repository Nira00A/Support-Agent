import { useMemo, useState } from 'react';
import { CLUSTER_LEVELS, type Cluster, type ClusterLevel } from '../../shared/types.ts';
import { call, content, duration, plural, refresh, swap, toast, useCall } from '../lib.ts';
import { Icon } from './marks.tsx';
import { LevelMap } from './LevelMap.tsx';
import { Meter } from './ui.tsx';

const LINES = ['blue', 'cyan', 'green', 'gold', 'orange', 'violet'] as const;

/** A full path for every role, how they connect, and what it takes to go from one to another. */
export function RolePaths({ mine, chosen }: { mine: string; chosen: string | undefined }) {
  const { index } = content();
  const role = index.roles.find((r) => r.id === chosen) ?? index.roles.find((r) => r.id === mine)!;
  const { data: stages, error } = useCall('progress.path', role.id);
  const { data: progress } = useCall('progress.all');
  const paths = useMemo(() => {
    const byId = new Map(index.clusters.map((c) => [c.id, c]));
    return new Map(index.paths.map((p) => [p.role, p.clusters.map((c) => byId.get(c)!)]));
  }, [index]);
  if (error) throw error;
  if (!stages || !progress) return null;

  const path = paths.get(role.id)!;
  const color = (id: string) => `var(--${LINES[index.roles.findIndex((r) => r.id === id) % LINES.length]})`;
  const left = (clusters: Cluster[]) => clusters.flatMap((c) => c.lessons).filter((l) => !progress[l]?.completed && !progress[l]?.known);
  const time = (lessons: string[]) => duration(lessons.reduce((n, l) => n + content().lessons.get(l)!.minutes, 0));
  const all = path.flatMap((c) => c.lessons);
  const next = index.roles.filter((r) => r.id !== role.id).map((r) => {
    const clusters = paths.get(r.id)!;
    const extra = clusters.filter((c) => !path.includes(c));
    const lessons = left(extra);
    return { role: r, extra, lessons, shared: 1 - extra.flatMap((c) => c.lessons).length / clusters.flatMap((c) => c.lessons).length };
  }).sort((a, b) => a.lessons.length - b.lessons.length);
  const adopt = async () => {
    try { await call('settings.update', { role: role.id }); await call('today.replan'); await refresh(); toast(`Your role is now ${role.title}`); } catch (e) { toast((e as Error).message, 'error'); }
  };

  return (
    <div className="role-paths">
      <section className="card">
        <header className="section-head"><h2>How the paths connect</h2></header>
        <p className="muted">Each line is a role and each stop a group of lessons. Where lines share a stop, you learn it once and it counts for both. Choose a line to see its path.</p>
        <Lines paths={paths} role={role.id} color={color} />
      </section>
      <section className="card">
        <header className="section-head"><h2>From {role.title}, you can go on to</h2></header>
        <ul className="next-roles">{next.map((n) => <NextRole key={n.role.id} {...n} color={color(n.role.id)} time={time(n.lessons)} />)}</ul>
      </section>
      <section>
        <header className="section-head path-head" style={{ '--line-color': color(role.id) } as React.CSSProperties}>
          <h2>{role.title}</h2><span className="muted">{plural(path.length, 'cluster')}, {all.length} lessons, {time(all)}. {all.length - left(path).length} done.</span>
          {role.id === mine ? <span className="muted push">Your role in Settings</span> : <button type="button" className="push" onClick={() => void adopt()}>Make this my role</button>}
        </header>
        <LevelMap key={role.id} stages={stages} />
      </section>
    </div>
  );
}

function NextRole({ role, extra, lessons, shared, color, time }: { role: { id: string; title: string }; extra: Cluster[]; lessons: string[]; shared: number; color: string; time: string }) {
  const [open, setOpen] = useState(false);
  return (
    <li style={{ '--line-color': color } as React.CSSProperties}>
      <button type="button" className="next-role" aria-expanded={open} onClick={() => setOpen(!open)}>
        <i aria-hidden="true" /><strong>{role.title}</strong>
        <span className="muted">{lessons.length ? `Learn ${plural(extra.length, 'more cluster')}: ${plural(lessons.length, 'lesson')}, ${time}` : 'You have learned everything it adds'}</span>
        <span className="overlap"><Meter value={shared} label={`Shared with ${role.title}`} /><span className="muted">{Math.round(shared * 100)}% covered by this path</span></span>
        <Icon name="right" />
      </button>
      {open && (
        <div className="bridge">
          <ul>{extra.map((c) => <li key={c.id}><b>{c.title}</b><span className="muted">{c.outcome} {plural(c.lessons.length, 'lesson')}.</span></li>)}</ul>
          <button type="button" onClick={() => { setOpen(false); swap(`roadmap/roles/${role.id}`); }}>See the {role.title} path</button>
        </div>
      )}
    </li>
  );
}

const NAMES = 236;
const TOP = 206;
const GAP = 36;

/** The paths drawn like a map of underground lines. The clusters run from left to right in the order to learn them. */
function Lines({ paths, role, color }: { paths: Map<string, Cluster[]>; role: string; color: (id: string) => string }) {
  const { clusters, roles } = content().index;
  const step = 26;
  const width = NAMES + clusters.length * step + 108;
  const height = TOP + roles.length * GAP;
  const x = (i: number) => NAMES + step / 2 + i * step;
  const y = (i: number) => TOP + i * GAP + GAP / 2;
  const mine = paths.get(role)!;
  const go = (id: string) => (e: React.MouseEvent) => { e.preventDefault(); swap(`roadmap/roles/${id}`); };
  const levels = ([1, 2, 3] as ClusterLevel[]).map((level) => ({ level, from: clusters.findIndex((c) => c.level === level), n: clusters.filter((c) => c.level === level).length }));
  return (
    <div className="lines">
      <svg width={width} height={height + 26} role="group" aria-label="Paths to every role">
        {levels.map(({ level, from, n }) => <g key={level} className="band"><rect x={x(from) - step / 2 + 2} y={TOP - 4} width={n * step - 4} height={height - TOP + 8} rx="8" /><text x={x(from) - step / 2 + 6} y={height + 21}>{CLUSTER_LEVELS[level]}</text></g>)}
        {clusters.map((c, i) => {
          const on = roles.flatMap((r, at) => (paths.get(r.id)!.includes(c) ? [at] : []));
          return (
            <g key={c.id} className={mine.includes(c) ? 'stop on' : 'stop'}>
              {on.length > 1 && <path className="change" d={`M ${x(i)} ${y(on[0]!)} V ${y(on.at(-1)!)}`} />}
              <text transform={`translate(${x(i) + 4} ${TOP - 12}) rotate(-52)`} onClick={mine.includes(c) ? () => document.getElementById(`stage-${c.title}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }) : undefined}><title>{`${c.title}. ${c.outcome}`}</title>{c.title}</text>
            </g>
          );
        })}
        {roles.map((r, at) => {
          const own = paths.get(r.id)!;
          const last = clusters.indexOf(own.at(-1)!);
          return (
            <a key={r.id} href={`#/roadmap/roles/${r.id}`} aria-current={r.id === role ? 'true' : undefined} aria-label={`${r.title}, ${own.length} clusters`} className={r.id === role ? 'line on' : 'line'} style={{ '--line-color': color(r.id) } as React.CSSProperties} onClick={go(r.id)}>
              <rect className="hit" x="0" y={y(at) - GAP / 2} width={width} height={GAP} />
              <text x="4" y={y(at) + 5}>{r.title}</text>
              <path d={`M ${x(0)} ${y(at)} H ${x(last)}`} pathLength="1" />
              {own.map((c) => { const i = clusters.indexOf(c); return <rect key={c.id} className="halt" x={x(i) - 6} y={y(at) - 6} width="12" height="12" rx="3"><title>{c.title}</title></rect>; })}
            </a>
          );
        })}
      </svg>
    </div>
  );
}
