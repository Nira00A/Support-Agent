import { Suspense } from 'react';
import { localDay } from '../../shared/dates.ts';
import { isBehind } from '../../shared/scoring.ts';
import { ActivityGrid } from '../components/ActivityGrid.tsx';
import { Icon } from '../components/marks.tsx';
import { LevelMap } from '../components/LevelMap.tsx';
import { MyPaths } from '../components/MyPaths.tsx';
import { RolePaths } from '../components/RolePaths.tsx';
import { Empty, PageHead, Stars, Tabs } from '../components/ui.tsx';
import { content, duration, plural, swap, useCall, useKept } from '../lib.ts';
import { soon } from '../soon.tsx';

const Network = soon(async () => (await import('../components/Network.tsx')).Network);

export function Roadmap({ view }: { view: string }) {
  const { data: stages, error } = useCall('progress.map');
  const { data: settings } = useCall('settings.get');
  const [year, setYear] = useKept('roadmap-year', false);
  if (error) throw error;
  if (!stages) return null;
  const levels = stages.flatMap((s) => s.levels);
  const done = levels.filter(isBehind).length;
  const [part, chosen] = view.split('/');
  const tab = part === 'all' || part === 'network' || part === 'roles' ? part : 'path';
  const role = content().index.roles.find((r) => r.id === settings?.role)?.title;
  return (
    <div className="page">
      <PageHead title="Roadmap" detail={`${role ?? ''}: ${done} of ${plural(levels.length, 'level')} complete`} />
      <details className="year" open={year} onToggle={(e) => setYear(e.currentTarget.open)}><summary><Icon name="right" size={14} />Your year</summary>{year && <ActivityGrid today={localDay()} />}</details>
      <Tabs label="Roadmap view" value={tab} onChange={(t) => swap(t === 'path' ? 'roadmap' : `roadmap/${t}`)} tabs={[{ id: 'path', label: 'My paths', icon: 'you' }, { id: 'roles', label: 'Paths to every role', icon: 'star' }, { id: 'all', label: `All ${content().lessons.size} lessons`, icon: 'all' }, { id: 'network', label: 'Prereq network', icon: 'network' }]} />
      {tab === 'all' ? <AllLessons /> : tab === 'network' ? <Suspense><Network /></Suspense> : tab === 'roles' ? settings && <RolePaths settings={settings} chosen={chosen} /> : settings && <><MyPaths settings={settings} /><LevelMap key={settings.role} stages={stages} role={settings.role} jump /></>}
    </div>
  );
}

function AllLessons() {
  const { data: progress } = useCall('progress.all');
  const { index } = content();
  if (!progress) return null;
  return (
    <div className="phases">
      {index.phases.map((phase) => {
        const lessons = index.lessons.filter((l) => l.phase === phase.number);
        if (lessons.length === 0) return <Empty key={phase.number}>No lessons.</Empty>;
        const done = lessons.filter((l) => progress[l.id]?.passed || progress[l.id]?.known).length;
        return (
          <details key={phase.number}>
            <summary><span className="count">{phase.number}</span><strong>{phase.title}</strong><span className="count">{done}/{lessons.length}</span></summary>
            <ul className="rows">
              {lessons.map((l) => {
                const p = progress[l.id]!;
                return (
                  <li key={l.id}><a href={`#/lesson/${l.id}`}><span className="count">{l.number}</span><span>{l.title}</span><span className="muted">{p.known ? 'Already known' : duration(l.minutes)}</span>
                    <Stars stars={{ notes: p.read, quiz: l.hasQuiz ? Boolean(p.bestQuiz && p.bestQuiz.score / p.bestQuiz.total >= 0.8) : null, questions: p.answered.length }} /></a></li>
                );
              })}
            </ul>
          </details>
        );
      })}
    </div>
  );
}
