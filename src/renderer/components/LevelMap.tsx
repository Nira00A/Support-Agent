import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CLUSTER_LEVELS, type MapLevel, type MapStage } from '../../shared/types.ts';
import { isBehind } from '../../shared/scoring.ts';
import { duration, reducedMotion } from '../lib.ts';
import { scrolls, usePane } from '../panes.ts';
import { Stars } from './ui.tsx';

const ROW = 132;
const BANNER = 128;
const SWING = [0.5, 1, 0.62, -0.5, -1, -0.62];

/** The winding path. Each lesson is a key, and the cursor marks the one to press next. */
export function LevelMap({ stages, jump = false, role = '' }: { stages: MapStage[]; jump?: boolean; /** Remembers where the pointer stood on this path, so it can be seen moving on. */ role?: string }) {
  const { place } = usePane();
  const holder = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(960);
  useLayoutEffect(() => {
    const el = holder.current!;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    setWidth(el.clientWidth);
    return () => observer.disconnect();
  }, []);
  // With `jump` the first visit opens at the current level. Coming back returns to wherever it was left.
  useLayoutEffect(() => { if (jump && !scrolls.has(place)) requestAnimationFrame(() => holder.current?.querySelector('[aria-current="step"]')?.scrollIntoView({ block: 'center' })); }, [jump]);

  const reach = Math.max(16, Math.min(190, width / 2 - 290));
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
  const here = nodes[current]?.level.lesson.id;
  // Where the pointer was when this path was last looked at.
  const [came] = useState(() => (role && !reducedMotion() ? localStorage.getItem(`map-at:${role}`) : null));
  useEffect(() => { if (role && here) localStorage.setItem(`map-at:${role}`, here); }, [role, here]);
  const start = came === null || came === here ? -1 : nodes.findIndex((n) => n.level.lesson.id === came);
  const moved = start >= 0 && start < current && isBehind(nodes[start]!.level);
  const reached = current < 0 ? nodes.length : current + 1;
  const line = (points: typeof nodes) => points.map((p, i) => {
    const from = points[i - 1];
    return from ? `C ${from.x} ${(from.y + p.y) / 2}, ${p.x} ${(from.y + p.y) / 2}, ${p.x} ${p.y}` : `M ${p.x} ${p.y}`;
  }).join(' ');

  return (
    <div ref={holder} className="level-map" style={{ height: y + 24 }}>
      <svg width={width} height={y} aria-hidden="true"><path className="path" d={line(nodes)} /><path className="path walked" d={line(nodes.slice(0, reached))} /></svg>
      {banners.map(({ stage, y: top }) => {
        const finished = stage.levels.filter(isBehind).length;
        return (
          <header key={stage.title} id={stage.level && `stage-${stage.title}`} className="stage" style={{ top }}>
            <h2>{stage.title}{stage.level && <span className={`chip step-${stage.level}`}>{CLUSTER_LEVELS[stage.level]}</span>}</h2><span className="count">{finished}/{stage.levels.length}</span><p>{stage.outcome}</p>
          </header>
        );
      })}
      {moved && <i className="walker" aria-hidden="true" style={{ offsetPath: `path("${line(nodes.slice(Math.max(start, current - 4), current + 1))}")` }} />}
      {nodes.map(({ level, x, y: top, side }) => (
        <a key={level.lesson.id} href={`#/lesson/${level.lesson.id}`} className={`level ${level.status} ${side} ${moved && level.status === 'current' ? 'arriving' : ''}`} style={{ left: x, top }} aria-current={level.status === 'current' ? 'step' : undefined}
          aria-label={`Level ${level.order}: ${level.lesson.title}${level.status === 'done' ? ', complete' : level.status === 'passed' ? ', two stars, passed' : level.status === 'known' ? ', already known' : ''}`}>
          <span className="key">{level.order}{level.status === 'current' && <i className="here" aria-hidden="true" />}</span>
          <span className="level-text"><strong>{level.lesson.title}</strong><span className="muted">{level.status === 'known' ? 'Already known' : duration(level.lesson.minutes)}</span><Stars stars={level.stars} /></span>
        </a>
      ))}
    </div>
  );
}
