import { useEffect, useRef, useState } from 'react';
import { plural, reducedMotion, useTheme } from '../lib.ts';

/** Each letter is one square and its colour. */
const SHAPES: string[][] = [
  ['.....YYYY.....', '...YYYYYYYY...', '..YYYWWYYYYY..', '..YYWYYYYYYY..', '..YYWYYYYYYY..', '..YYYYYYYYYY..', '...YYYYYYYY...', '....YYYYYY....', '....YYYYYY....', '.....WWWW.....', '.....BBBB.....', '.....WWWW.....', '......BB......'],
  ['..C..C..C..C..', '..C..C..C..C..', 'CCBBBBBBBBBBCC', '..BBBBBBBBBB..', '..BBWWWWWWBB..', 'CCBBWCCCCWBBCC', '..BBWCCCCWBB..', '..BBWCCCCWBB..', 'CCBBWWWWWWBBCC', '..BBBBBBBBBB..', '..BBBBBBBBBB..', 'CC.C..CC..C.CC', '..C..C..C..C..'],
  ['......WW......', '.....WWWW.....', '.....WWWW.....', '....WWCCWW....', '....WWCCWW....', '....WWWWWW....', '....WWWWWW....', '...BWWWWWWB...', '..BBWWWWWWBB..', '..BB.WWWW.BB..', '......YY......', '.....YYYY.....', '......YY......'],
  ['....WWWW......', '..WWWW........', '.WWWW....B....', '.WWW....BBB...', 'WWWW.....B....', 'WWW...........', 'WWW........C..', 'WWWW.......W..', '.WWWW....WWW..', '.WWWWWWWWWW...', '..WWWWWWWW....', '....WWWW......'],
];
const COLORS: Record<string, string> = { W: '--text', B: '--blue', C: '--cyan', Y: '--gold' };
const HEIGHT = 210;
const HOLD = 2600;
const DUST = 46;
const spots = SHAPES.map((rows) => rows.flatMap((row, y) => [...row].flatMap((c, x) => (c === '.' ? [] : [{ x: x - row.length / 2, y: y - rows.length / 2, c }]))));
const COUNT = Math.max(...spots.map((s) => s.length)) + DUST;

/** Loose squares that gather into one shape after another while Claude works. */
export function Thinking({ since, known }: { since: number; known: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const theme = useTheme();
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);

  useEffect(() => {
    const el = canvas.current!;
    const draw = el.getContext('2d')!;
    const style = getComputedStyle(document.documentElement);
    const color = Object.fromEntries(Object.entries(COLORS).map(([k, name]) => [k, style.getPropertyValue(name).trim()]));
    const quiet = style.getPropertyValue('--line-strong').trim();
    let width = 0;
    const measure = () => {
      width = el.clientWidth;
      const dense = devicePixelRatio || 1;
      el.width = width * dense; el.height = HEIGHT * dense;
      draw.setTransform(dense, 0, 0, dense, 0, 0);
    };
    measure();
    const size = 11;
    const bits = Array.from({ length: COUNT }, () => ({ x: Math.random() * width, y: Math.random() * HEIGHT, vx: 0, vy: 0, tx: 0, ty: 0, c: '', pull: 0.03 + Math.random() * 0.05, turn: Math.random() * Math.PI * 2 }));
    const form = (shape: number) => {
      const free = [...bits].map((b) => ({ b, at: Math.random() })).sort((a, b) => a.at - b.at).map(({ b }) => b);
      free.forEach((b, i) => {
        const spot = spots[shape]![i];
        b.c = spot?.c ?? '';
        b.tx = spot ? width / 2 + spot.x * size : Math.random() * width;
        b.ty = spot ? HEIGHT / 2 + spot.y * size : Math.random() * HEIGHT;
      });
    };
    const paint = (t: number) => {
      draw.clearRect(0, 0, width, HEIGHT);
      for (const b of bits) {
        const drift = b.c ? 0 : 7;
        draw.globalAlpha = b.c ? 1 : 0.7;
        draw.fillStyle = b.c ? color[b.c]! : quiet;
        const side = b.c ? size - 1 : 4;
        draw.fillRect(Math.round(b.x + Math.cos(t / 900 + b.turn) * drift), Math.round(b.y + Math.sin(t / 700 + b.turn) * drift), side, side);
      }
    };
    form(0);
    if (reducedMotion()) { for (const b of bits) { b.x = b.tx; b.y = b.ty; } paint(0); return; }
    let shape = 0;
    let next = performance.now() + HOLD;
    let frame = 0;
    const step = (t: number) => {
      if (t > next) {
        shape = (shape + 1) % spots.length;
        next = t + HOLD;
        // A push outwards first, so one shape bursts before the next one gathers.
        for (const b of bits) { const a = Math.atan2(b.y - HEIGHT / 2, b.x - width / 2) + (Math.random() - 0.5); const power = 6 + Math.random() * 13; b.vx += Math.cos(a) * power * 1.8; b.vy += Math.sin(a) * power * 0.7; }
        form(shape);
      }
      for (const b of bits) {
        b.vx = (b.vx + (b.tx - b.x) * b.pull) * 0.8;
        b.vy = (b.vy + (b.ty - b.y) * b.pull) * 0.8;
        b.x += b.vx; b.y += b.vy;
      }
      paint(t);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    const observer = new ResizeObserver(() => { if (el.clientWidth !== width) { measure(); form(shape); } });
    observer.observe(el);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [theme]);

  return (
    <div className="thinking" role="status" aria-label="Claude is working on new ideas">
      <canvas ref={canvas} style={{ height: HEIGHT }} aria-hidden="true" />
      <p><strong>Claude is working on new ideas</strong><span className="count" aria-hidden="true">{Math.max(0, Math.round((now - since) / 1000))} s</span></p>
      <p className="muted">{known ? `It has read your ${plural(known, 'earlier idea')} and must come back with something else.` : 'It is weighing up many directions and will keep the best three.'} You can leave this page and come back.</p>
    </div>
  );
}
