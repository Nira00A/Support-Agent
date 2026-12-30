import { useEffect, useRef, useState } from 'react';
import { formatDay } from '../../shared/dates.ts';
import type { SearchHit, TodayView } from '../../shared/types.ts';
import { call, go, noteRoute, plural, reducedMotion, toast, totalPoints, useAction, useCall, useKey, useTheme } from '../lib.ts';
import { Flame, Icon, Moon } from './marks.tsx';
import { Dialog, Inline, useInk } from './ui.tsx';

const NAV: { label: string; path: string; owns: string[]; menu?: [string, string][] }[] = [
  { label: 'Today', path: 'today', owns: ['today'] },
  { label: 'Learn', path: 'roadmap', owns: ['roadmap', 'lesson', 'courses', 'course', 'video', 'my-hackathons', 'notes', 'note'], menu: [['Roadmap', 'roadmap'], ['Courses', 'courses'], ['My hackathons', 'my-hackathons'], ['Notes', 'notes']] },
  { label: 'My maps', path: 'maps', owns: ['maps', 'map'] },
  { label: 'Practice', path: 'practice', owns: ['practice', 'question', 'exercise', 'leetcode'], menu: [['Questions', 'practice'], ['LeetCode', 'leetcode'], ['Reviews', 'practice/reviews'], ['Exercises', 'practice/exercises']] },
  { label: 'Compete', path: 'hackathons', owns: ['hackathons', 'calendar'], menu: [['Hackathons', 'hackathons'], ['Calendar', 'calendar']] },
  { label: 'News', path: 'news', owns: ['news', 'article'] },
  { label: 'Jobs', path: 'jobs', owns: ['jobs'] },
  { label: 'Settings', path: 'settings', owns: ['settings'] },
];

export function TopBar({ screen, id }: { screen: string; id: string }) {
  const { data: today } = useCall('today.get');
  const [closed, setClosed] = useState(false);
  const [searching, setSearching] = useState(false);
  const theme = useTheme();
  const update = useAction('settings.update');
  const nav = useInk(screen);
  useKey((e) => (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k', () => setSearching(true));
  const here = id && ['practice', 'settings'].includes(screen) ? `${screen}/${id}` : screen;

  return (
    <header className="top">
      <a className="brand" href="#/today"><Moon />Cobalt</a>
      <nav ref={nav} aria-label="Sections" className={closed ? 'menus-closed' : undefined} onMouseLeave={() => setClosed(false)}>
        {NAV.map((n) => {
          const on = n.owns.includes(screen);
          return (
            <div key={n.path} data-on={on}>
              <a href={`#/${n.path}`} aria-current={on ? 'page' : undefined} onClick={() => setClosed(true)}>{n.label}</a>
              {n.menu && <div className="menu">{n.menu.map(([label, path]) => <a key={path} href={`#/${path}`} aria-current={here === path ? 'page' : undefined} onClick={(e) => { setClosed(true); e.currentTarget.blur(); }}>{label}</a>)}</div>}
            </div>
          );
        })}
        <span className="ink" aria-hidden="true" />
      </nav>
      <div className="top-end">
        <UpdateButton />
        {today && <LevelBar today={today} />}
        <Bell today={today ?? undefined} />
        <button type="button" className="icon-button" aria-label="Search" title="Search (Ctrl+K)" onClick={() => setSearching(true)}><Icon name="search" /></button>
        <button type="button" className="icon-button" aria-label={theme === 'dark' ? 'Use the light theme' : 'Use the dark theme'} onClick={() => update.mutate({ theme: theme === 'dark' ? 'light' : 'dark' })}><Icon name="theme" /></button>
      </div>
      {searching && <Search onClose={() => setSearching(false)} />}
    </header>
  );
}

/** Shows only when there is a newer Cobalt. One press downloads it, the next restarts into it. */
function UpdateButton() {
  const { data: state } = useCall('updates.state');
  const download = useAction('updates.download');
  const install = useAction('updates.install');
  if (state?.status === 'available') return <button type="button" className="update" title={state.message || `Download Cobalt ${state.version}`} onClick={() => download.mutate(undefined)}>{state.message ? 'Try update again' : 'Update'}</button>;
  if (state?.status === 'downloading') return <button type="button" className="update" disabled>Downloading {state.percent}%</button>;
  if (state?.status === 'ready') return <button type="button" className="update" title={`Closes Cobalt, installs ${state.version} and opens it again`} disabled={install.isPending} onClick={() => install.mutate(undefined)}>Restart to update</button>;
  return null;
}

let lastClick = { x: 0, y: 0 };
addEventListener('pointerdown', (e) => { lastClick = { x: e.clientX, y: e.clientY }; }, true);

/** Streak and level. New points fly here from wherever they were earned. */
function LevelBar({ today }: { today: TodayView }) {
  const bar = useRef<HTMLDivElement>(null);
  const before = useRef<{ total: number; level: number } | null>(null);
  const [risen, setRisen] = useState<number | null>(null);
  const total = totalPoints(today.level);
  const { level, into, size } = today.level;

  useEffect(() => {
    const old = before.current;
    before.current = { total, level };
    if (!old || total <= old.total) return;
    if (level > old.level) {
      setRisen(level);
      setTimeout(() => setRisen(null), reducedMotion() ? 2500 : 1000);
    }
    if (reducedMotion() || !bar.current) return;
    const to = bar.current.getBoundingClientRect();
    const from = lastClick.y > 70 ? lastClick : { x: innerWidth / 2, y: innerHeight / 2 };
    const point = Object.assign(document.createElement('span'), { className: 'points', textContent: `+${total - old.total}` });
    point.style.left = `${to.left + to.width / 2}px`;
    point.style.top = `${to.top}px`;
    document.body.append(point);
    const shift = `translate(${from.x - to.left - to.width / 2}px, ${from.y - to.top}px)`;
    point.animate([{ transform: `${shift} scale(1)`, opacity: 0 }, { transform: `${shift} translateY(-18px) scale(1.35)`, opacity: 1, offset: 0.3 }, { transform: 'none', opacity: 0.2 }], { duration: 850, easing: 'cubic-bezier(.4,0,.3,1)' }).onfinish = () => point.remove();
  }, [total, level]);

  return (
    <>
      <span className="streak" title={`${plural(today.streak, 'day')} in a row`}><Flame label={`${plural(today.streak, 'day')} streak`} /><b>{today.streak}</b></span>
      <div ref={bar} className="level-bar" title={`${into} of ${size} points to level ${level + 1}`} role="img" aria-label={`Level ${level}, ${into} of ${size} points`}><i><b style={{ transform: `scaleX(${into / size})` }} /></i><span>Lv. {level}</span><span>{total}</span></div>
      {risen !== null && <div className="risen" role="status"><Moon size={96} /><strong>Level {risen}</strong></div>}
    </>
  );
}

function Bell({ today }: { today: TodayView | undefined }) {
  const [open, setOpen] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  const { data: reviews } = useCall('progress.reviews');
  const { data: leet } = useCall('leetcode.state');
  const { data: news } = useCall('news.state');
  const { data: hackathons } = useCall('hackathons.state');
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !holder.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener('pointerdown', away);
    addEventListener('keydown', away);
    return () => { removeEventListener('pointerdown', away); removeEventListener('keydown', away); };
  }, [open]);
  const due = (reviews?.length ?? 0) + (leet?.due.length ?? 0);
  const items: { text: string; detail: string; route: string; late?: boolean }[] = [
    ...(due ? [{ text: `${plural(due, 'review')} due`, detail: 'Questions you were unsure of', route: 'practice/reviews' }] : []),
    ...(today?.deadlines ?? []).map((d) => ({ text: d.title, detail: d.daysLeft === 0 ? 'Ends today' : `${plural(d.daysLeft, 'day')} left`, route: `hackathons/${d.id}`, late: d.daysLeft <= 1 })),
    ...(today?.nextSteps ?? []).map((s) => ({ text: `${s.company}: ${s.text || 'next step'}`, detail: s.overdue ? `Was due ${formatDay(s.day)}` : formatDay(s.day), route: `jobs/${s.id}`, late: s.overdue })),
    ...([['News', news?.sync.error, 'news'], ['Hackathons', hackathons?.sync.error, 'hackathons'], ['LeetCode', leet?.sync.error, 'settings/apps']] as const).flatMap(([name, error, route]) => (error ? [{ text: `${name} did not update`, detail: error, route }] : [])),
  ];
  return (
    <div ref={holder} className="bell">
      <button type="button" className="icon-button" aria-label={items.length ? `${plural(items.length, 'notification')}` : 'Notifications'} aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="bell" />{items.length > 0 && <i className="dot" />}</button>
      {open && (
        <div className="popover">
          {items.length === 0 ? <p className="muted">Nothing needs you right now.</p> : <ul>{items.map((i) => <li key={i.route + i.text}><button type="button" onClick={() => { setOpen(false); go(i.route); }}><span>{i.text}</span><small className={i.late ? 'late' : undefined}>{i.detail}</small></button></li>)}</ul>}
        </div>
      )}
    </div>
  );
}

const KINDS = { lesson: 'Lesson', question: 'Question', exercise: 'Exercise', leetcode: 'LeetCode', note: 'Note', course: 'Course' } as const;

function Search({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const [hits, setHits] = useState<SearchHit[]>([]);
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      call('content.search', text.trim()).then((found) => { if (current) { setHits(found); setActive(0); } }).catch((e: Error) => toast(e.message, 'error'));
    }, 80);
    return () => { current = false; clearTimeout(timer); };
  }, [text]);
  const choose = (hit: SearchHit | undefined) => { if (hit) { onClose(); go(hit.kind === 'note' ? noteRoute(hit.id) : hit.kind === 'course' ? `courses/${hit.id}` : `${hit.kind}/${hit.id}`); } };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') choose(hits[active]);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = Math.max(0, Math.min(hits.length - 1, active + (e.key === 'ArrowDown' ? 1 : -1)));
      setActive(next);
      document.getElementById(`hit-${next}`)?.scrollIntoView({ block: 'nearest' });
    }
  };
  return (
    <Dialog title="Search" onClose={onClose} wide>
      <input autoFocus value={text} placeholder="Lessons, questions, LeetCode, notes and courses" role="combobox" aria-label="Search everything" aria-expanded={hits.length > 0} aria-controls="hits" aria-activedescendant={hits.length ? `hit-${active}` : undefined} onChange={(e) => setText(e.target.value)} onKeyDown={keys} />
      <ul id="hits" role="listbox" aria-label="Results">
        {hits.map((h, i) => (
          <li key={h.kind + h.id} id={`hit-${i}`} role="option" aria-selected={i === active} onClick={() => choose(h)} onMouseMove={() => setActive(i)}><span className="muted">{KINDS[h.kind]}</span><span><Inline text={h.title} /></span><span className="muted">{h.kind === 'exercise' ? '' : h.detail}</span></li>
        ))}
      </ul>
      {text.trim() !== '' && hits.length === 0 && <p className="muted">Nothing matches.</p>}
    </Dialog>
  );
}
