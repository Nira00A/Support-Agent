import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Moon, Robot } from './components/marks.tsx';
import { Toasts } from './components/ui.tsx';
import { SectionStrip, TopBar } from './components/TopBar.tsx';
import { call, content, currentPlace, goBack, refresh, scrolls, setIndex, toast, useCall, useKey, useRoute } from './lib.ts';
import { PARENTS } from './sections.ts';
import { Today } from './screens/Today.tsx';

// Only Today is in the first download. The rest arrive as they are opened, and then stay.
const load = <P,>(screen: () => Promise<React.ComponentType<P>>) => lazy(async () => ({ default: await screen() }));
const Setup = load(async () => (await import('./screens/Setup.tsx')).Setup);
const StorageProblem = load(async () => (await import('./screens/StorageProblem.tsx')).StorageProblem);
const Learn = load(async () => (await import('./screens/Roadmap.tsx')).Roadmap);
const Lesson = load(async () => (await import('./screens/Lesson.tsx')).Lesson);
const Courses = load(async () => (await import('./screens/Courses.tsx')).Courses);
const Course = load(async () => (await import('./screens/Courses.tsx')).CourseScreen);
const VideoLink = load(async () => (await import('./screens/Courses.tsx')).VideoLink);
const Notes = load(async () => (await import('./screens/Notes.tsx')).Notes);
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
const Projects = load(async () => (await import('./screens/Projects.tsx')).Projects);
const Revision = load(async () => (await import('./screens/Revision.tsx')).Revision);
const Mistakes = load(async () => (await import('./screens/Mistakes.tsx')).Mistakes);
const Statistics = load(async () => (await import('./screens/Statistics.tsx')).Statistics);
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
  useEffect(() => { if (theme) document.documentElement.dataset['theme'] = theme; }, [theme]);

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
  const { screen, id } = useRoute();
  const main = useRef<HTMLElement>(null);
  const { data: settings } = useCall('settings.get');
  const full = settings?.agentFull ?? false;
  // A panel down the right side is part of the window, so it is there again after a restart.
  const [dock, setDock] = useState<'never' | 'open' | 'closed'>(() => (full && localStorage.getItem('agent') === 'open' ? 'open' : 'never'));
  useEffect(() => localStorage.setItem('agent', dock), [dock]);
  const [busy, setBusy] = useState(false);
  const toggle = () => setDock((d) => (d === 'open' ? 'closed' : 'open'));
  useKey((e) => (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j', toggle);
  useKey((e) => e.altKey && e.key === 'ArrowLeft', () => goBack(PARENTS[screen]));
  useEffect(() => {
    const mouse = (e: MouseEvent) => { if (e.button === 3) { e.preventDefault(); goBack(PARENTS[screen]); } };
    addEventListener('mouseup', mouse);
    return () => removeEventListener('mouseup', mouse);
  }, [screen]);
  // Pages with their own parts, such as Practice and its tabs, stay in place while those change.
  const page = ['practice', 'roadmap', 'notes', 'news', 'jobs', 'settings', 'projects', 'revision', 'posts', 'resumes', 'mistakes'].includes(screen) ? screen : `${screen}/${id}`;
  useScrollMemory(main, page);

  return (
    <div className={full && dock === 'open' ? 'shell beside' : 'shell'}>
      <TopBar screen={screen} id={id} />
      <main ref={main} className={screen === 'map' ? 'canvas-main' : undefined}>
        <SectionStrip screen={screen} id={id} />
        <div key={page} className="travel"><Suspense fallback={<div className="page" aria-busy="true" />}><Screen screen={screen} id={id} /></Suspense></div>
      </main>
      {dock !== 'never' && <Suspense><Dock open={dock === 'open'} place={{ screen, id }} onClose={() => setDock('closed')} onBusy={setBusy} /></Suspense>}
      <button type="button" className="bot" aria-label={dock === 'open' ? 'Close agent' : 'Open agent'} aria-expanded={dock === 'open'} title="Agent (Ctrl+J)" onClick={toggle}><Robot busy={busy} /></button>
      <Toasts />
    </div>
  );
}

/** Puts a page back where it was left. Content that loads late gets a moment to appear first. */
function useScrollMemory(main: React.RefObject<HTMLElement | null>, page: string) {
  useEffect(() => {
    const el = main.current!;
    const save = () => scrolls.set(currentPlace(), el.scrollTop);
    el.addEventListener('scroll', save, { passive: true });
    return () => el.removeEventListener('scroll', save);
  }, [main]);
  useLayoutEffect(() => {
    const el = main.current!;
    const wanted = scrolls.get(currentPlace()) ?? 0;
    const until = performance.now() + 700;
    let frame = 0;
    const settle = () => {
      el.scrollTop = wanted;
      if (Math.abs(el.scrollTop - wanted) > 1 && performance.now() < until) frame = requestAnimationFrame(settle);
    };
    settle();
    const stop = () => cancelAnimationFrame(frame);
    el.addEventListener('wheel', stop, { passive: true, once: true });
    return () => { stop(); el.removeEventListener('wheel', stop); };
  }, [main, page]);
}

function Screen({ screen, id }: { screen: string; id: string }) {
  switch (screen) {
    case 'today': return <Today />;
    case 'roadmap': return <Learn view={id} />;
    case 'lesson': return content().lessons.has(id) ? <Lesson id={id} /> : <Missing />;
    case 'courses': return id ? <Course id={Number(id)} /> : <Courses />;
    case 'course': return <Course id={Number(id)} />;
    case 'video': return <VideoLink id={id} />;
    case 'notes': case 'note': return <Notes id={id} />;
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
    case 'projects': return <Projects view={id} />;
    case 'revision': return <Revision view={id} />;
    case 'mistakes': return <Mistakes view={id} />;
    case 'statistics': return <Statistics />;
    case 'resumes': return <Resumes view={id} />;
    case 'posts': return <Posts view={id} />;
    case 'settings': return <SettingsScreen view={id} />;
    default: return <Missing />;
  }
}

function Missing() {
  return <div className="page"><Moon size={48} /><h1>Not found</h1><p>This page is not in Cobalt any more. <a href="#/today">Open Today</a>.</p></div>;
}
