import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationLinkDatum, type SimulationNodeDatum } from 'd3-force';
import { useEffect, useRef, useState } from 'react';
import type { NoteGraph as Graph } from '../../shared/types.ts';
import { useTheme } from '../lib.ts';

interface Dot extends SimulationNodeDatum { id: string; title: string; item: string; missing: boolean; size: number }

/** Every note as a dot and every link as a line. Drag to look around, use the wheel to zoom, click to open. */
export function NoteGraph({ graph, onOpen }: { graph: Graph; onOpen: (id: string, missing: boolean) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const theme = useTheme();
  const [hover, setHover] = useState('');
  const open = useRef(onOpen);
  open.current = onOpen;

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext('2d')!;
    const color = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
    const paint = { line: color('line-strong'), text: color('text'), muted: color('muted'), blue: color('blue'), ground: color('ground') };
    const count = new Map<string, number>();
    for (const l of graph.links) for (const id of [l.source, l.target]) count.set(id, (count.get(id) ?? 0) + 1);
    const dots: Dot[] = graph.nodes.map((n) => ({ ...n, size: 4 + Math.min(9, Math.sqrt(count.get(n.id) ?? 0) * 2.4) }));
    const links: SimulationLinkDatum<Dot>[] = graph.links.map((l) => ({ ...l }));
    const near = new Map<string, Set<string>>();
    for (const l of graph.links) { near.set(l.source, (near.get(l.source) ?? new Set()).add(l.target)); near.set(l.target, (near.get(l.target) ?? new Set()).add(l.source)); }
    let view = { x: 0, y: 0, k: 1 };
    let over: Dot | null = null;
    let width = 0;
    let height = 0;
    const draw = () => {
      const scale = devicePixelRatio;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.translate(width / 2 + view.x, height / 2 + view.y);
      ctx.scale(view.k, view.k);
      const lit = (id: string) => !over || id === over.id || near.get(over.id)?.has(id);
      for (const l of links) {
        const [a, b] = [l.source as Dot, l.target as Dot];
        ctx.globalAlpha = !over || a === over || b === over ? 0.9 : 0.15;
        ctx.strokeStyle = paint.line;
        ctx.lineWidth = 1 / view.k;
        ctx.beginPath(); ctx.moveTo(a.x!, a.y!); ctx.lineTo(b.x!, b.y!); ctx.stroke();
      }
      ctx.font = `${12 / view.k}px "Inter Variable", sans-serif`;
      ctx.textAlign = 'center';
      for (const d of dots) {
        ctx.globalAlpha = lit(d.id) ? 1 : 0.2;
        ctx.fillStyle = d === over ? paint.text : d.missing ? paint.ground : d.item ? paint.blue : paint.muted;
        ctx.strokeStyle = paint.muted;
        ctx.beginPath(); ctx.arc(d.x!, d.y!, d.size, 0, 7); ctx.fill();
        if (d.missing) ctx.stroke();
        if (d === over || (lit(d.id) && (over || view.k > 0.9))) { ctx.fillStyle = paint.text; ctx.fillText(d.title.length > 34 ? `${d.title.slice(0, 33)}…` : d.title, d.x!, d.y! + d.size + 14 / view.k); }
      }
      ctx.globalAlpha = 1;
    };
    const simulation = forceSimulation(dots).force('link', forceLink<Dot, SimulationLinkDatum<Dot>>(links).id((d) => d.id).distance(70)).force('charge', forceManyBody().strength(-120).distanceMax(500)).force('center', forceCenter()).force('x', forceX(0).strength(0.05)).force('y', forceY(0).strength(0.05)).force('collide', forceCollide<Dot>((d) => d.size + 6)).stop();
    // Settled before the first drawing, so nothing jumps about.
    simulation.tick(Math.max(30, Math.min(220, Math.round(60_000 / Math.max(1, dots.length)))));
    const fit = () => {
      width = el.clientWidth; height = el.clientHeight;
      el.width = width * devicePixelRatio; el.height = height * devicePixelRatio;
      const reach = Math.max(1, ...dots.map((d) => Math.max(Math.abs(d.x!) / (width / 2 - 60), Math.abs(d.y!) / (height / 2 - 50))));
      view = { x: 0, y: 0, k: Math.min(1.4, 1 / reach) };
      draw();
    };
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    const find = (e: MouseEvent) => {
      const box = el.getBoundingClientRect();
      const [x, y] = [(e.clientX - box.left - width / 2 - view.x) / view.k, (e.clientY - box.top - height / 2 - view.y) / view.k];
      return dots.findLast((d) => Math.hypot(d.x! - x, d.y! - y) < d.size + 5 / view.k) ?? null;
    };
    let drag: { x: number; y: number; moved: boolean } | null = null;
    const down = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY, moved: false }; el.setPointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => {
      if (drag) {
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 3 || drag.moved) { view = { ...view, x: view.x + e.clientX - drag.x, y: view.y + e.clientY - drag.y }; drag = { x: e.clientX, y: e.clientY, moved: true }; draw(); }
        return;
      }
      const found = find(e);
      if (found !== over) { over = found; el.style.cursor = found ? 'pointer' : 'grab'; setHover(found?.title ?? ''); draw(); }
    };
    const up = (e: PointerEvent) => { const clicked = drag && !drag.moved ? find(e) : null; drag = null; if (clicked) open.current(clicked.missing ? clicked.title : clicked.id, clicked.missing); };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const k = Math.max(0.15, Math.min(4, view.k * Math.exp(-e.deltaY / 500)));
      const box = el.getBoundingClientRect();
      const [px, py] = [e.clientX - box.left - width / 2, e.clientY - box.top - height / 2];
      view = { x: px - ((px - view.x) / view.k) * k, y: py - ((py - view.y) / view.k) * k, k };
      draw();
    };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('wheel', wheel, { passive: false });
    return () => { observer.disconnect(); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('wheel', wheel); };
  }, [graph, theme]);

  return <canvas ref={canvas} className="note-graph" role="img" aria-label={`${graph.nodes.length} notes and ${graph.links.length} links. The list on the left opens the same notes.`} title={hover} />;
}
