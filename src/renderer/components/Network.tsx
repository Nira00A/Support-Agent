import { useEffect, useMemo, useRef, useState } from 'react';
import type { LessonMeta } from '../../shared/types.ts';
import { content, go, plural, useCall, useKept } from '../lib.ts';
import { Choice } from './ui.tsx';

const COLUMN = 236;
const ROW = 46;
const BOX = { width: 188, height: 34 };

interface Spot { lesson: LessonMeta; x: number; y: number }

/** Lays lessons out left to right, so that everything a lesson needs is on its left. */
function layout(ids: Set<string>): { spots: Map<string, Spot>; width: number; height: number } {
  const { lessons } = content();
  const depth = new Map<string, number>();
  const measure = (id: string, path: Set<string>): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    if (path.has(id)) return 0;
    path.add(id);
    const d = Math.max(-1, ...(lessons.get(id)?.needs ?? []).filter((n) => ids.has(n)).map((n) => measure(n, path))) + 1;
    path.delete(id);
    depth.set(id, d);
    return d;
  };
  const columns: string[][] = [];
  for (const id of ids) (columns[measure(id, new Set())] ??= []).push(id);
  const row = new Map<string, number>();
  const spots = new Map<string, Spot>();
  const tallest = Math.max(1, ...columns.map((c) => c?.length ?? 0));
  columns.forEach((column, x) => {
    // Each lesson sits near the average height of what it needs, which keeps lines short.
    const wish = (id: string) => { const above = (lessons.get(id)?.needs ?? []).filter((n) => row.has(n)).map((n) => row.get(n)!); return above.length ? above.reduce((a, b) => a + b, 0) / above.length : tallest / 2; };
    column.sort((a, b) => wish(a) - wish(b) || a.localeCompare(b));
    const top = (tallest - column.length) / 2;
    column.forEach((id, i) => { row.set(id, top + i); spots.set(id, { lesson: lessons.get(id)!, x: x * COLUMN + 8, y: (top + i) * ROW + 8 }); });
  });
  return { spots, width: columns.length * COLUMN, height: tallest * ROW + 16 };
}

/** What each lesson builds on, drawn from the lists the lessons themselves give. */
export function Network() {
  const { data: progress } = useCall('progress.all');
  const { data: settings } = useCall('settings.get');
  const [scope, setScope] = useKept<'path' | 'all'>('network-scope', 'path');
  const [phase, setPhase] = useKept('network-phase', -1);
  const [focus, setFocus] = useState<string | null>(null);
  const holder = useRef<HTMLDivElement>(null);
  const { index, lessons } = content();
  const role = settings?.role;

  const { spots, width, height, links, after } = useMemo(() => {
    const ids = new Set<string>();
    const add = (id: string) => { const l = lessons.get(id); if (!l || ids.has(id)) return; ids.add(id); l.needs.forEach(add); };
    if (scope === 'path') index.roles.find((r) => r.id === role)?.stages.forEach((s) => s.lessons.forEach(add));
    else for (const l of index.lessons) if (phase < 0) ids.add(l.id); else if (l.phase === phase) { ids.add(l.id); l.needs.forEach((n) => { if (lessons.has(n)) ids.add(n); }); }
    const laid = layout(ids);
    const pairs: [string, string][] = [];
    const later = new Map<string, string[]>();
    for (const id of ids) for (const n of lessons.get(id)!.needs) if (ids.has(n)) { pairs.push([n, id]); later.set(n, [...(later.get(n) ?? []), id]); }
    return { ...laid, links: pairs, after: later };
  }, [scope, phase, role, index, lessons]);

  // Hovering shows the whole chain before a lesson, and what it opens next.
  const chain = useMemo(() => {
    if (!focus) return null;
    const lit = new Set<string>();
    const back = (id: string) => { if (lit.has(id)) return; lit.add(id); lessons.get(id)?.needs.forEach((n) => { if (spots.has(n)) back(n); }); };
    back(focus);
    after.get(focus)?.forEach((id) => lit.add(id));
    return lit;
  }, [focus, spots, after, lessons]);
  useEffect(() => { const el = holder.current; if (el) { el.scrollLeft = 0; el.scrollTop = Math.max(0, (height - el.clientHeight) / 2); } }, [height, scope, phase]);

  if (!progress || !settings) return null;
  const done = (id: string) => Boolean(progress[id]?.completed || progress[id]?.known);
  return (
    <div className="stack">
      <div className="card filters"><div>
        <Choice label="Lessons shown" value={scope} options={[{ value: 'path', label: 'Current path' }, { value: 'all', label: 'All lessons' }]} onChange={setScope} />
        {scope === 'all' && <select aria-label="Phase" value={phase} onChange={(e) => setPhase(Number(e.target.value))}><option value={-1}>Every phase</option>{index.phases.map((p) => <option key={p.number} value={p.number}>{p.number}. {p.title}</option>)}</select>}
        <span className="muted">{plural(spots.size, 'lesson')}, {plural(links.length, 'link')}. Point at one to see what it needs.</span>
      </div></div>
      <div ref={holder} className="network" onMouseLeave={() => setFocus(null)}>
        <svg width={width} height={height} role="group" aria-label="Lessons and what they need">
          <g>{links.map(([a, b]) => {
            const [from, to] = [spots.get(a)!, spots.get(b)!];
            const lit = chain && chain.has(a) && chain.has(b);
            const [x1, y1, x2, y2] = [from.x + BOX.width, from.y + BOX.height / 2, to.x, to.y + BOX.height / 2];
            const bend = Math.max(24, (x2 - x1) / 2);
            return <path key={`${a}>${b}`} className={lit ? 'lit' : chain ? 'dim' : undefined} d={`M${x1} ${y1}C${x1 + bend} ${y1} ${x2 - bend} ${y2} ${x2} ${y2}`} />;
          })}</g>
          {[...spots.values()].map(({ lesson, x, y }) => (
            <g key={lesson.id} transform={`translate(${x} ${y})`}><a href={`#/lesson/${lesson.id}`} className={`${done(lesson.id) ? 'done' : ''} ${chain ? (chain.has(lesson.id) ? 'lit' : 'dim') : ''}`} onMouseEnter={() => setFocus(lesson.id)} onFocus={() => setFocus(lesson.id)} onClick={(e) => { e.preventDefault(); go(`lesson/${lesson.id}`); }}>
              <title>{lesson.title}{done(lesson.id) ? ', done' : ''}</title><rect width={BOX.width} height={BOX.height} rx="7" /><text x="10" y="21">{lesson.title.length > 27 ? `${lesson.title.slice(0, 26)}…` : lesson.title}</text>
            </a></g>
          ))}
        </svg>
      </div>
    </div>
  );
}
