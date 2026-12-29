import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react';
import { localDay } from '../../shared/dates.ts';
import type { MapLevel, MapStage } from '../../shared/types.ts';
import { ActivityGrid } from '../components/ActivityGrid.tsx';
import { Empty, PageHead, Stars, Tabs } from '../components/ui.tsx';
import { content, currentPlace, duration, plural, scrolls, swap, useCall } from '../lib.ts';

const Network = lazy(async () => ({ default: (await import('../components/Network.tsx')).Network }));

export function Roadmap({ view }: { view: string }) {
  const { data: stages, error } = useCall('progress.map');
  const { data: settings } = useCall('settings.get');
  if (error) throw error;
  if (!stages) return null;
  const levels = stages.flatMap((s) => s.levels);
  const done = levels.filter((l) => l.status === 'done' || l.status === 'known').length;
  const tab = view === 'all' || view === 'network' ? view : 'path';
  const role = content().index.roles.find((r) => r.id === settings?.role)?.title;
  return (
    <div className="page">
      <PageHead title="Roadmap" detail={`${role ?? ''}: ${done} of ${plural(levels.length, 'level')} complete`} />
      <ActivityGrid today={localDay()} />
      <Tabs label="Roadmap view" value={tab} onChange={(t) => swap(t === 'path' ? 'roadmap' : `roadmap/${t}`)} tabs={[{ id: 'path', label: 'My path', icon: 'you' }, { id: 'all', label: `All ${content().lessons.size} lessons`, icon: 'all' }, { id: 'network', label: 'Prereq network', icon: 'network' }]} />
      {tab === 'all' ? <AllLessons /> : tab === 'network' ? <Suspense><Network /></Suspense> : <LevelMap stages={stages} />}
    </div>
  );
}

const ROW = 132;
const BANNER = 128;
const SWING = [0.5, 1, 0.62, -0.5, -1, -0.62];

/** The winding path. Each lesson is a key, and the cursor marks the one to press next. */
function LevelMap({ stages }: { stages: MapStage[] }) {
  const holder = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(960);
  useLayoutEffect(() => {
    const el = holder.current!;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    setWidth(el.clientWidth);
    return () => observer.disconnect();
  }, []);
  // The first visit opens at the current level. Coming back returns to wherever it was left.
  useLayoutEffect(() => { if (!scrolls.has(currentPlace())) requestAnimationFrame(() => holder.current?.querySelector('[aria-current="step"]')?.scrollIntoView({ block: 'center' })); }, []);

  const reach = Math.min(190, width / 2 - 290);
  let y = 0;
  let order = 0;
  const banners: { stage: MapStage; y: number }[] = [];
  const nodes: { level: MapLevel; x: number; y: number; side: 'left' | 'right' }[] = [];
  for (const stage of stages) {
    banners.push({ stage, y });
    y += BANNER;
    for (const level of stage.levels) {
      const swing = SWING[order++ % SWING.length]!;
      nodes.push({ level, x: width / 2 + swing * reach, y: y + ROW / 2, side: swing > 0 ? 'right' : 'left' });
      y += ROW;
    }
  }
  const current = nodes.findIndex((n) => n.level.status === 'current');
  const reached = current < 0 ? nodes.length : current + 1;
  const line = (points: typeof nodes) => points.map((p, i) => {
    const from = points[i - 1];
    return from ? `C ${from.x} ${(from.y + p.y) / 2}, ${p.x} ${(from.y + p.y) / 2}, ${p.x} ${p.y}` : `M ${p.x} ${p.y}`;
  }).join(' ');

  return (
    <div ref={holder} className="level-map" style={{ height: y + 24 }}>
      <svg width={width} height={y} aria-hidden="true"><path className="path" d={line(nodes)} /><path className="path walked" d={line(nodes.slice(0, reached))} /></svg>
      {banners.map(({ stage, y: top }) => {
        const finished = stage.levels.filter((l) => l.status === 'done' || l.status === 'known').length;
        return (
          <header key={stage.title} className="stage" style={{ top }}>
            <h2>{stage.title}</h2><span className="count">{finished}/{stage.levels.length}</span><p>{stage.outcome}</p>
          </header>
        );
      })}
      {nodes.map(({ level, x, y: top, side }) => (
        <a key={level.lesson.id} href={`#/lesson/${level.lesson.id}`} className={`level ${level.status} ${side}`} style={{ left: x, top }} aria-current={level.status === 'current' ? 'step' : undefined}
          aria-label={`Level ${level.order}: ${level.lesson.title}${level.status === 'done' ? ', complete' : level.status === 'known' ? ', already known' : ''}`}>
          <span className="key">{level.order}{level.status === 'current' && <i className="here" aria-hidden="true" />}</span>
          <span className="level-text"><strong>{level.lesson.title}</strong><span className="muted">{level.status === 'known' ? 'Already known' : duration(level.lesson.minutes)}</span><Stars stars={level.stars} /></span>
        </a>
      ))}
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
        const done = lessons.filter((l) => progress[l.id]?.completed || progress[l.id]?.known).length;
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
