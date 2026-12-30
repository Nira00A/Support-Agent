import type { Settings } from '../../shared/types.ts';
import { call, content, duration, plural, refresh, toast, useAction, useCall } from '../lib.ts';
import { Icon } from './marks.tsx';
import { Meter } from './ui.tsx';

const title = (role: string) => content().index.roles.find((r) => r.id === role)!.title;

/** Follows another path. It joins My paths, and Today is planned from it at once. */
export async function followPath(role: string): Promise<void> {
  try {
    await call('settings.update', { role });
    await call('today.replan');
    await refresh();
    toast(`Today now follows ${title(role)}. Progress on your other paths is kept.`);
  } catch (error) { toast((error as Error).message, 'error'); }
}

export function PathSelect({ settings }: { settings: Settings }) {
  const others = content().index.roles.filter((r) => !settings.paths.includes(r.id));
  return (
    <select aria-label="Path" value={settings.role} onChange={(e) => void followPath(e.target.value)}>
      <optgroup label="My paths">{settings.paths.map((p) => <option key={p} value={p}>{title(p)}</option>)}</optgroup>
      {others.length > 0 && <optgroup label="Add a path">{others.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</optgroup>}
    </select>
  );
}

/** Every path the owner has chosen, how far each has come, and which one Today follows. */
export function MyPaths({ settings }: { settings: Settings }) {
  const { data: progress } = useCall('progress.all');
  const remove = useAction('settings.update', () => toast('Path removed. Its lessons keep their progress.'));
  if (!progress) return null;
  const { clusters, paths } = content().index;
  return (
    <ul className="my-paths" aria-label="My paths">
      {settings.paths.map((role) => {
        const own = paths.find((p) => p.role === role)!.clusters;
        const lessons = clusters.filter((c) => own.includes(c.id)).flatMap((c) => c.lessons);
        const left = lessons.filter((l) => !progress[l]?.completed && !progress[l]?.known);
        const on = role === settings.role;
        return (
          <li key={role} className={on ? 'card on' : 'card'}>
            <header><h2>{title(role)}</h2>{!on && <button type="button" className="icon-button" aria-label={`Remove ${title(role)}`} onClick={() => remove.mutate({ paths: settings.paths.filter((p) => p !== role) })}><Icon name="close" size={14} /></button>}</header>
            <Meter value={1 - left.length / lessons.length} label={`${title(role)} progress`} color={on ? 'blue' : 'green'} />
            <p className="muted">{lessons.length - left.length} of {plural(lessons.length, 'lesson')}, {duration(left.reduce((n, l) => n + content().lessons.get(l)!.minutes, 0))} left</p>
            {on ? <span className="good">Today follows this path</span> : <button type="button" onClick={() => void followPath(role)}>Switch to this path</button>}
          </li>
        );
      })}
      <li className="card add"><a href="#/roadmap/roles"><Icon name="plus" /> Add a path</a></li>
    </ul>
  );
}
