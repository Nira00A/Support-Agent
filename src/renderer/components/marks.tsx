/** Pixel drawings and line icons. The pixel ones are written as they look, one letter for each square. */
const MOON = [
  '....WWWW....',
  '..WWWW......',
  '.WWWW....B..',
  '.WWW....BBB.',
  'WWWW.....B..',
  'WWW.........',
  'WWW.........',
  'WWWW.......W',
  '.WWWW....WW.',
  '.WWWWWWWWWW.',
  '..WWWWWWWW..',
  '....WWWW....',
];

function Pixels({ rows, colors, size, className, label }: { rows: string[]; colors: Record<string, string>; size: number; className?: string; label?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox={`0 0 ${rows[0]!.length} ${rows.length}`} shapeRendering="crispEdges" {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      {rows.flatMap((row, y) => [...row.matchAll(/([A-Z])\1*/g)].map((m) => <rect key={`${m.index}-${y}`} x={m.index} y={y} width={m[0].length} height="1" fill={colors[m[1]!]} />))}
    </svg>
  );
}
export const Moon = ({ size = 28 }: { size?: number }) => <Pixels rows={MOON} colors={{ W: 'var(--text)', B: 'var(--blue)' }} size={size} />;

export function Flame({ size = 24, label }: { size?: number; label?: string }) {
  return (
    <svg className="flame" width={size} height={size} viewBox="0 0 11 12" shapeRendering="crispEdges" {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      <path fill="#ea580c" d="M5 0h1v2h1v1h1v2h1V4h1v5H9v2H8v1H3v-1H2V9H1V6h1V4h1v1h1V2h1z" />
      <path className="lick" fill="#fbbf24" d="M5 5h1v2h1v1h1v3H3V8h1V7h1z" /><path className="lick other" fill="#fbbf24" d="M4 6h1v1h2v1h1v3H3V9h1z" />
    </svg>
  );
}

export function Robot({ size = 36, busy = false }: { size?: number; busy?: boolean }) {
  return (
    <svg className={busy ? 'robot busy' : 'robot'} width={size} height={size} viewBox="0 0 14 12" shapeRendering="crispEdges" aria-hidden="true">
      <path fill="var(--text)" d="M6 0h2v2h4v8H2V2h4zM0 5h1v3H0zM13 5h1v3h-1zM4 11h2v1H4zM8 11h2v1H8z" /><path fill="var(--ground)" d="M3 3h8v5H3z" />
      <g className="eyes" fill="var(--blue)"><path d="M4 4h2v2H4zM8 4h2v2H8z" /></g>
    </svg>
  );
}

const ICONS = {
  check: 'm5 12 5 5 9-10', left: 'm14 6-6 6 6 6', right: 'm10 6 6 6-6 6', close: 'M6 6l12 12M18 6 6 18', plus: 'M12 5v14M5 12h14',
  star: 'm12 4 2.4 5 5.6.7-4 3.9 1 5.4-5-2.7L7 19l1-5.4-4-3.9 5.6-.7z', random: 'M4 7h3l9 10h4M4 17h3l2-2M14 9l2-2h4M18 5l2 2-2 2M18 15l2 2-2 2',
  all: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', you: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6', design: 'M4 20V8l8-4 8 4v12zM9 20v-6h6v6',
  lab: 'M9 4h6M10 4v6l-5 9h14l-5-9V4', sum: 'M18 5H6l6 7-6 7h12', bulb: 'M9 17h6M10 20h4M8 14a6 6 0 1 1 8 0l-1 3H9z', network: 'M9 4h6v5H9zM3 15h6v5H3zM15 15h6v5h-6zM12 9v3M6 15v-3h12v3',
  bell: 'M6 9a6 6 0 1 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 0 0 4 0', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M20 20l-4-4', theme: 'M20 14A8.5 8.5 0 0 1 10 4a8 8 0 1 0 10 10z',
  note: 'M5 4h10l4 4v12H5zM14 4v5h5M8 13h8M8 16h5', play: 'M8 5v14l11-7z', refresh: 'M20 5v5h-5M4 19v-5h5M19 10a7.5 7.5 0 0 0-13-3M5 14a7.5 7.5 0 0 0 13 3', send: 'M12 19V5M6 11l6-6 6 6', stop: 'M7 7h10v10H7z',
  side: 'M4 5h16v14H4zM15 5v14', shrink: 'M4 5h16v14H4zM12 12h8v7h-8z',
  chats: 'M4 5h16v11H9l-5 4z', out: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6', trash: 'M5 7h14M10 4h4M7 7l1 13h8l1-13', talk: 'M4 5h16v11h-7l-4 4v-4H4zM8 9h8M8 12h5', target: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 12h.01', page: 'M6 3h9l4 4v14H6zM9 11h7M9 15h7M9 7h3', image: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 9.5h.01', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', folder: 'M3 6h6l2 2h10v11H3z', flag: 'M6 21V4M6 5h11l-2 4 2 4H6',
  split: 'M4 5h16v14H4zM12 5v14M12 12h8', prompt: 'm5 8 5 4-5 4M12 17h7', grip: 'M9 7h.01M9 12h.01M9 17h.01M15 7h.01M15 12h.01M15 17h.01', up: 'm6 14 6-6 6 6', down: 'm6 10 6 6 6-6',
  clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M12 8v4l3 2',
} as const;
export type IconName = keyof typeof ICONS;
export const Icon = ({ name, size = 16 }: { name: IconName; size?: number }) => <svg className="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]} /></svg>;
