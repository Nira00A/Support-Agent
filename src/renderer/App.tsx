import { Suspense, useEffect, useState } from 'react';
import { Moon, Robot } from './components/marks.tsx';
import { Toasts } from './components/ui.tsx';
import { Panes } from './components/Panes.tsx';
import { TopBar } from './components/TopBar.tsx';
import { call, content, dockShare, goBack, refresh, routeOf, setIndex, toast, useCall, useKey } from './lib.ts';
import { CHOOSE, readPath, useSplit } from './panes.ts';
import { PARENTS, readPad } from './sections.ts';
import { Today } from './screens/Today.tsx';
import { fetchRest, soon as load } from './soon.tsx';

// The app opens with Today alone. The rest follows right after, so that every page then opens at once.
const Setup = load(async () => (await import('./screens/Setup.tsx')).Setup);
const StorageProblem = load(async () => (await import('./screens/StorageProblem.tsx')).StorageProblem);
const Learn = load(async () => (await import('./screens/Roadmap.tsx')).Roadmap);
const Lesson = load(async () => (await import('./screens/Lesson.tsx')).Lesson);
const Courses = load(async () => (await import('./screens/Courses.tsx')).Courses);
const Course = load(async () => (await import('./screens/Courses.tsx')).CourseScreen);
const VideoLink = load(async () => (await import('./screens/Courses.tsx')).VideoLink);
const Notes = load(async () => (await import('./screens/Notes.tsx')).Notes);
const Pad = load(async () => (await import('./screens/Pad.tsx')).Pad);
const Choose = load(async () => (await import('./screens/Choose.tsx')).Choose);
const Maps = load(async () => (await import('./screens/Maps.tsx')).Maps);
const MapEditor = load(async () => (await import('./screens/Maps.tsx')).MapEditor);
const Practice = load(async () => (await import('./screens/Practice.tsx')).Practice);
const QuestionScreen = load(async () => (await import('./screens/Practice.tsx')).QuestionScreen);
const Exercise = load(async () => (await import('./screens/Exercise.tsx')).Exercise);
const LeetCode = load(async () => (await import('./screens/LeetCode.tsx')).LeetCode);
const LeetProblem = load(async () => (await import('./screens/LeetCode.tsx')).LeetProblemScreen);
const Hackathons = load(async () => (await import('./screens/Hackathons.tsx')).Hackathons);
const Hackathon = load(async () => (await import('./screens/Hackathons.tsx')).HackathonScreen);
const MyHackathons = load(async () => (await import('./screens/Hackathons.tsx')).MyHackathons);
const Calendar = load(async () => (await import('./screens/Calendar.tsx')).Calendar);
const News = load(async () => (await import('./screens/News.tsx')).News);
const Article = load(async () => (await import('./screens/News.tsx')).ArticleScreen);
const Applications = load(async () => (await import('./screens/Applications.tsx')).Applications);
const SettingsScreen = load(async () => (await import('./screens/Settings.tsx')).SettingsScreen);
const Mock = load(async () => (await import('./screens/Interviews.tsx')).Mock);
const Design = load(async () => (await import('./screens/Interviews.tsx')).Design);
const InterviewRoom = load(async () => (await import('./screens/InterviewRoom.tsx')).InterviewRoom);
const TakeHomes = load(async () => (await import('./screens/TakeHomes.tsx')).TakeHomes);
const TakeHome = load(async () => (await import('./screens/TakeHomes.tsx')).TakeHomeScreen);
const Readiness = load(async () => (await import('./screens/Readiness.tsx')).ReadinessScreen);
const Companies = load(async () => (await import('./screens/Companies.tsx')).Companies);
const Company = load(async () => (await import('./screens/Companies.tsx')).CompanyScreen);
const Mistakes = load(async () => (await import('./screens/Mistakes.tsx')).Mistakes);
const Resumes = load(async () => (await import('./screens/Resumes.tsx')).Resumes);
const Posts = load(async () => (await import('./screens/Posts.tsx')).Posts);
const Dock = load(async () => (await import('./components/Dock.tsx')).Dock);

export function App() {
  const storage = useCall('storage.state');
  const index = useCall('content.index');
  if (storage.error ?? index.error) throw storage.error ?? index.error;
  if (!storage.data || !index.data) return null;
  setIndex(index.data);
  if (storage.data.status !== 'ready') return <><Suspense><StorageProblem state={storage.data} /></Suspense><Toasts /></>;
  return <Ready />;
}

function Ready() {
  const settings = useCall('settings.get');
  const theme = settings.data?.theme;
  useEffect(() => { if (theme) { document.documentElement.dataset['theme'] = theme; localStorage.setItem('theme', theme); } }, [theme]);

  // Work done in the editor, and a new day, are noticed when the owner comes back to the window.
  useEffect(() => {
    const back = async () => {
      const passed = await call('exercises.collect').catch(() => []);
      const { exercises, questions } = content().index;
      for (const id of passed) toast(`Exercise solved: ${[...exercises, ...questions].find((e) => e.id === id)?.title ?? id}`);
      await refresh();
    };
    void back();
    const onFocus = () => void back();
    addEventListener('focus', onFocus);
    return () => removeEventListener('focus', onFocus);
  }, []);

  if (settings.error) throw settings.error;
  if (!settings.data) return null;
  return settings.data.onboarded ? <Shell /> : <><Suspense><Setup settings={settings.data} /></Suspense><Toasts /></>;
}

function Shell() {
  const { panes, active } = useSplit();
  // The bar and the agent follow the screen in use.
  const { screen, id } = readPath(panes.find((p) => p.id === active)!.path);
  // Beside its page, a note is about that page.
  const place = screen === 'pad' ? readPath(routeOf(readPad(id).item)) : { screen, id };
  const { data: settings } = useCall('settings.get');
  const full = settings?.agentFull ?? false;
  // A panel down the right side is part of the window, so it is there again after a restart.
  const [dock, setDock] = useState<'never' | 'open' | 'closed'>(() => (full && localStorage.getItem('agent') === 'open' ? 'open' : 'never'));
  useEffect(() => localStorage.setItem('agent', dock), [dock]);
  /** How much of the window the panel takes, in percent. */
  const [share, setShare] = useState(() => dockShare(Number(localStorage.getItem('agent-share'))));
  useEffect(() => localStorage.setItem('agent-share', String(share)), [share]);
  const [busy, setBusy] = useState(false);
  useEffect(fetchRest, []);
  const toggle = () => setDock((d) => (d === 'open' ? 'closed' : 'open'));
  useKey((e) => (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j', toggle);
  useKey((e) => e.altKey && e.key === 'ArrowLeft', () => goBack(PARENTS[screen]));
  useEffect(() => {
    const mouse = (e: MouseEvent) => { if (e.button === 3) { e.preventDefault(); goBack(PARENTS[screen]); } };
    addEventListener('mouseup', mouse);
    return () => removeEventListener('mouseup', mouse);
  }, [screen]);

  return (
    <div className={full && dock === 'open' ? 'shell beside' : 'shell'} style={{ '--share': `${share}vw` } as React.CSSProperties}>
      <TopBar screen={screen} id={id} />
      <Panes draw={draw} />
      {dock !== 'never' && <Suspense><Dock open={dock === 'open'} share={share} onShare={setShare} place={place} onClose={() => setDock('closed')} onBusy={setBusy} /></Suspense>}
      <button type="button" className="bot" aria-label={dock === 'open' ? 'Close agent' : 'Open agent'} aria-expanded={dock === 'open'} title="Agent (Ctrl+J)" onClick={toggle}><Robot busy={busy} /></button>
      <Toasts />
    </div>
  );
}

const draw = (screen: string, id: string) => <Suspense fallback={<div className="page" aria-busy="true" />}><Screen screen={screen} id={id} /></Suspense>;

function Screen({ screen, id }: { screen: string; id: string }) {
  switch (screen) {
    case 'today': return <Today />;
    case 'roadmap': return <Learn view={id} />;
    case 'lesson': return content().lessons.has(id) ? <Lesson id={id} /> : <Missing />;
    case 'courses': return id ? <Course id={Number(id)} /> : <Courses />;
    case 'course': return <Course id={Number(id)} />;
    case 'video': return <VideoLink id={id} />;
    case 'notes': case 'note': return <Notes id={id} />;
    case 'pad': return <Pad id={id} />;
    case CHOOSE: return <Choose />;
    case 'maps': return <Maps />;
    case 'map': return <MapEditor id={id} />;
    case 'practice': return <Practice view={id} />;
    case 'question': return content().questions.has(id) ? <QuestionScreen id={id} /> : <Missing />;
    case 'exercise': return <Exercise id={id} />;
    case 'leetcode': return id ? <LeetProblem slug={id} /> : <LeetCode />;
    case 'my-hackathons': return <MyHackathons />;
    case 'hackathons': return id ? <Hackathon id={id} /> : <Hackathons />;
    case 'calendar': return <Calendar />;
    case 'news': return <News day={id} />;
    case 'article': return <Article id={id} />;
    case 'jobs': return <Applications focus={Number(id) || null} />;
    case 'mock': return <Mock />;
    case 'design': return <Design />;
    case 'interview': return <InterviewRoom id={Number(id)} />;
    case 'take-homes': return id ? <TakeHome id={Number(id)} /> : <TakeHomes />;
    case 'readiness': return <Readiness />;
    case 'companies': return id ? <Company id={Number(id)} /> : <Companies />;
    case 'mistakes': return <Mistakes view={id} />;
    case 'resumes': return <Resumes view={id} />;
    case 'posts': return <Posts view={id} />;
    case 'settings': return <SettingsScreen view={id} />;
    default: return <Missing />;
  }
}

function Missing() {
  return <div className="page"><Moon size={48} /><h1>Not found</h1><p>This page is not in Cobalt any more. <a href="#/today">Open Today</a>.</p></div>;
}
