import { useEffect, useRef, useState } from 'react';
import type { SearchHit } from '../shared/types.ts';
import { Inline, Toasts } from './components/ui.tsx';
import { call, content, go, plural, refresh, setIndex, toast, useCall, useKey, useRoute } from './lib.ts';
import { Applications } from './screens/Applications.tsx';
import { Exercise } from './screens/Exercise.tsx';
import { Lesson } from './screens/Lesson.tsx';
import { MapEditor, Maps } from './screens/Maps.tsx';
import { Practice, QuestionScreen } from './screens/Practice.tsx';
import { Roadmap } from './screens/Roadmap.tsx';
import { SettingsScreen } from './screens/Settings.tsx';
import { Setup } from './screens/Setup.tsx';
import { StorageProblem } from './screens/StorageProblem.tsx';
import { Today } from './screens/Today.tsx';

const NAV = [
  { path: 'today', label: 'Today', owns: ['today'] },
  { path: 'roadmap', label: 'Roadmap', owns: ['roadmap', 'lesson'] },
  { path: 'maps', label: 'My maps', owns: ['maps', 'map'] },
  { path: 'practice', label: 'Practice', owns: ['practice', 'question', 'exercise'] },
  { path: 'applications', label: 'Applications', owns: ['applications'] },
  { path: 'settings', label: 'Settings', owns: ['settings'] },
];

export function App() {
  const storage = useCall('storage.state');
  const index = useCall('content.index');
  if (storage.error ?? index.error) throw storage.error ?? index.error;
  if (!storage.data || !index.data) return null;
  setIndex(index.data);
  if (storage.data.status !== 'ready') return <><StorageProblem state={storage.data} /><Toasts /></>;
  return <Ready />;
}

function Ready() {
  const settings = useCall('settings.get');
  const theme = settings.data?.theme;
  useEffect(() => { if (theme) document.documentElement.dataset['theme'] = theme; }, [theme]);

  // Work done in the editor, and a new day, are noticed when the owner comes back to the window.
  useEffect(() => {
    const back = async () => {
      const passed = await call('exercises.collect').catch(() => []);
      for (const id of passed) toast(`Exercise solved: ${content().index.exercises.find((e) => e.id === id)?.title ?? id}`);
      await refresh();
    };
    void back();
    const onFocus = () => void back();
    addEventListener('focus', onFocus);
    return () => removeEventListener('focus', onFocus);
  }, []);

  if (settings.error) throw settings.error;
  if (!settings.data) return null;
  return settings.data.onboarded ? <Shell /> : <><Setup settings={settings.data} /><Toasts /></>;
}

function Shell() {
  const { screen, id } = useRoute();
  const main = useRef<HTMLElement>(null);
  const today = useCall('today.get');
  useEffect(() => { main.current?.scrollTo(0, 0); }, [screen, id]);

  return (
    <div className="shell">
      <nav className="side" aria-label="Sections">
        <p className="brand"><span aria-hidden="true" className="cursor" />Cobalt</p>
        <ul>{NAV.map((n) => <li key={n.path}><a href={`#/${n.path}`} aria-current={n.owns.includes(screen) ? 'page' : undefined}>{n.label}</a></li>)}</ul>
        {today.data && <p className="side-foot">{plural(today.data.streak, 'day')} streak<br />{plural(today.data.points, 'point')} today</p>}
      </nav>
      <main ref={main} className={screen === 'map' ? 'canvas-main' : undefined}><Screen screen={screen} id={id} /></main>
      <Prompt />
      <Toasts />
    </div>
  );
}

function Screen({ screen, id }: { screen: string; id: string }) {
  switch (screen) {
    case 'today': return <Today />;
    case 'roadmap': return <Roadmap view={id} />;
    case 'lesson': return content().lessons.has(id) ? <Lesson key={id} id={id} /> : <Missing />;
    case 'maps': return <Maps />;
    case 'map': return <MapEditor key={id} id={id} />;
    case 'practice': return <Practice view={id} />;
    case 'question': return content().questions.has(id) ? <QuestionScreen key={id} id={id} /> : <Missing />;
    case 'exercise': return <Exercise key={id} id={id} />;
    case 'applications': return <Applications focus={Number(id) || null} />;
    case 'settings': return <SettingsScreen />;
    default: return <Missing />;
  }
}

function Missing() {
  return <div className="page"><h1>Not found</h1><p>This page is not in the current curriculum. <a href="#/roadmap">Open the roadmap</a>.</p></div>;
}

const KINDS = { lesson: 'Lesson', question: 'Question', exercise: 'Exercise' } as const;

/** The search line at the foot of the window. Ctrl+K reaches it from anywhere. */
function Prompt() {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const [hits, setHits] = useState<SearchHit[]>([]);
  useKey((e) => (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k', () => { input.current?.focus(); input.current?.select(); });

  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      call('content.search', text.trim()).then((found) => { if (current) { setHits(found); setActive(0); } }).catch(() => {});
    }, 80);
    return () => { current = false; clearTimeout(timer); };
  }, [text]);

  const close = () => { setOpen(false); setText(''); input.current?.blur(); };
  const choose = (hit: SearchHit | undefined) => { if (hit) { close(); go(`${hit.kind}/${hit.id}`); } };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') close();
    else if (e.key === 'Enter') choose(hits[active]);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = Math.max(0, Math.min(hits.length - 1, active + (e.key === 'ArrowDown' ? 1 : -1)));
      setActive(next);
      document.getElementById(`hit-${next}`)?.scrollIntoView({ block: 'nearest' });
    } else return;
  };
  const showing = open && text.trim() !== '';

  return (
    <div className="prompt" role="search">
      {showing && (
        <ul id="hits" role="listbox" aria-label="Results">
          {hits.map((h, i) => (
            <li key={h.kind + h.id} id={`hit-${i}`} role="option" aria-selected={i === active} onMouseDown={(e) => { e.preventDefault(); choose(h); }} onMouseMove={() => setActive(i)}>
              <span className="muted">{KINDS[h.kind]}</span><span><Inline text={h.title} /></span><span className="muted">{h.kind === 'exercise' ? '' : h.detail}</span>
            </li>
          ))}
          {hits.length === 0 && <li className="muted" role="presentation">No lesson, question or exercise matches.</li>}
        </ul>
      )}
      <label><span aria-hidden="true">&gt;</span>
        <input ref={input} value={text} placeholder="Search lessons, questions and exercises" role="combobox" aria-expanded={showing} aria-controls="hits" aria-activedescendant={showing ? `hit-${active}` : undefined}
          onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onChange={(e) => { setText(e.target.value); setOpen(true); }} onKeyDown={keys} />
        <kbd>Ctrl K</kbd>
      </label>
    </div>
  );
}
