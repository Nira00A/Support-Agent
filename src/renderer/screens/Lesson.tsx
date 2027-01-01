import { Suspense, useEffect, useRef, useState } from 'react';
import { Markdown } from '../components/LazyMarkdown.tsx';
import { Icon } from '../components/marks.tsx';
import { MoveOn } from '../components/MoveOn.tsx';
import { NotePanel } from '../components/NotePanel.tsx';
import { QuestionCard } from '../components/QuestionCard.tsx';
import { Quiz } from '../components/Quiz.tsx';
import { PageHead, Star, StarButton, Tabs } from '../components/ui.tsx';
import type { LessonMeta } from '../../shared/types.ts';
import { content, duration, plural, reducedMotion, toast, useAction, useCall, useKept } from '../lib.ts';
import { soon } from '../soon.tsx';

const ProblemForm = soon(async () => (await import('../components/ProblemForm.tsx')).ProblemForm);

type Tab = 'notes' | 'quiz' | 'questions';

export function Lesson({ id }: { id: string }) {
  const lesson = content().lessons.get(id)!;
  const phase = content().index.phases.find((p) => p.number === lesson.phase);
  const { data, error } = useCall('content.lesson', id);
  const { data: progress } = useCall('progress.lesson', id);
  const [tab, setTab] = useKept<Tab>(`lesson-tab:${id}`, 'notes');
  const [writing, setWriting] = useState(false);
  const read = useAction('progress.read', () => { toast('Notes star earned'); setTab(lesson.hasQuiz ? 'quiz' : 'questions'); });
  const known = useAction('progress.known');
  const head = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    head.current?.scrollIntoView();
  }, [tab]);

  // What was earned while this page is open. That is the moment to show the way to the next lesson.
  const wasPassed = useRef<boolean | undefined>(undefined);
  const [moving, setMoving] = useState(false);
  const next = useNextLesson(id);
  const wasComplete = useRef<boolean | undefined>(undefined);
  useEffect(() => {
    if (!progress) return;
    if (wasPassed.current === false && progress.passed) setMoving(true);
    else if (wasComplete.current === false && progress.completed) toast(`Level complete: ${lesson.title}`);
    wasPassed.current = progress.passed;
    wasComplete.current = progress.completed;
  }, [progress, lesson.title]);

  if (error) throw error;
  if (!data || !progress) return null;
  const quizPassed = Boolean(progress.bestQuiz && progress.bestQuiz.score / progress.bestQuiz.total >= 0.8);
  const exercises = content().index.exercises.filter((e) => e.lesson === id || lesson.exercises.includes(e.id));
  const tabs: { id: Tab; label: string; on: boolean }[] = [
    { id: 'notes', label: 'Notes', on: progress.read },
    ...(data.quiz ? [{ id: 'quiz' as const, label: 'Quiz', on: quizPassed }] : []),
    { id: 'questions', label: `Interview questions ${Math.min(3, progress.answered.length)}/${Math.min(3, data.questions.length)}`, on: progress.answered.length >= Math.min(3, data.questions.length) },
  ];

  const needs = lesson.needs.map((n) => content().lessons.get(n)).filter((l) => l !== undefined);

  return (
    <div className="page reading lesson">
      <PageHead title={lesson.title} back="roadmap" detail={`${phase?.title}, lesson ${lesson.number}, ${duration(lesson.minutes)}`}>
        <StarButton kind="lesson" id={id} />
        {progress.passed && !moving && next && <a className="button" href={`#/lesson/${next.id}`}>Next lesson<Icon name="right" /></a>}
        {progress.completed ? <span className="good"><Icon name="check" />Complete</span> : <label className="check"><input type="checkbox" checked={progress.known} onChange={(e) => known.mutate({ id, known: e.target.checked })} />I already know this</label>}
      </PageHead>
      <div className="lesson-summary"><Markdown text={lesson.summary} />{needs.length > 0 && <p className="hint">Builds on {needs.map((n, i) => <span key={n.id}>{i > 0 && ', '}<a href={`#/lesson/${n.id}`}>{n.title}</a></span>)}</p>}</div>
      <div>
      <div ref={head} className="tab-anchor" />
      <Tabs label="Lesson parts" value={tab} panel="panel" onChange={setTab} tabs={tabs.map((t) => ({ id: t.id, label: <><Star on={t.on} />{t.label}</> }))} />
      <div id="panel" role="tabpanel">
        {tab === 'notes' && (
          <Notes id={id} body={data.body}>
            {exercises.length > 0 && <section><h2>Practise in your editor</h2><p>Optional. These do not affect the level.</p><ul className="rows">{exercises.map((e) => <li key={e.id}><a href={`#/exercise/${e.id}`}><span>{e.title}</span><span className="muted">{e.difficulty}, {duration(e.minutes)}</span></a></li>)}</ul></section>}
            <div className="actions end">
              {progress.read ? <><span className="good">You have read these notes.</span><button type="button" onClick={() => setTab(data.quiz ? 'quiz' : 'questions')}>{data.quiz ? 'Go to the quiz' : 'Go to the questions'}</button></>
                : <button type="button" className="primary" onClick={() => read.mutate(id)}>I have read the notes</button>}
            </div>
          </Notes>
        )}
        {tab === 'quiz' && data.quiz && <Quiz lessonId={id} quiz={data.quiz} best={progress.bestQuiz} />}
        {tab === 'questions' && <div className="question-list"><p className="muted">Answer and rate any three to earn the star. Any rating counts, so be honest.</p>
          {data.questions.map((q) => <QuestionCard key={q} id={q} compact />)}
          {data.more.length > 0 && <details><summary>{plural(data.more.length, 'more question')} on this lesson</summary><div className="question-list">{data.more.map((q) => <QuestionCard key={q} id={q} compact />)}</div></details>}
          <div className="card write-more"><p><b>Want more?</b> Your agent can write new questions from this lesson's text.</p><button type="button" onClick={() => setWriting(true)}>Write more</button></div>
        </div>}
      </div>
      </div>
      <NotePanel item={`lesson/${id}`} title={lesson.title} />
      {moving && next && <MoveOn to={next} stars={progress.stars} of={data.quiz ? 3 : 2} onStay={() => setMoving(false)} />}
      {writing && <Suspense><ProblemForm lesson={{ id, title: lesson.title }} onClose={() => setWriting(false)} /></Suspense>}
    </div>
  );
}

/** The lesson the roadmap points at now, or the one after this in its own group when this is not on the path. */
function useNextLesson(id: string): LessonMeta | undefined {
  const { data: stages } = useCall('progress.map');
  const levels = stages?.flatMap((s) => s.levels) ?? [];
  const pointed = levels.find((l) => l.status === 'current')?.lesson.id;
  if (pointed && pointed !== id && levels.some((l) => l.lesson.id === id)) return content().lessons.get(pointed);
  const { lessons } = content().index;
  const at = lessons.findIndex((l) => l.id === id);
  return pointed === id ? undefined : lessons[at + 1]?.phase === lessons[at]?.phase ? lessons[at + 1] : content().lessons.get(pointed ?? '');
}

/** The notes with an outline, and a way back to the section where reading stopped. */
function Notes({ id, body, children }: { id: string; body: string; children: React.ReactNode }) {
  const holder = useRef<HTMLDivElement>(null);
  const [sections, setSections] = useState<string[]>([]);
  const [active, setActive] = useState(0);
  const key = `place:${id}`;
  const [resume, setResume] = useState(() => Number(localStorage.getItem(key)) || 0);
  const headings = () => [...holder.current!.querySelectorAll<HTMLElement>('.prose h2')];

  // The reader arrives a moment after the page, so headings are collected when they appear.
  useEffect(() => {
    const collect = () => setSections((old) => { const found = headings().map((h) => h.textContent ?? ''); return found.join('\n') === old.join('\n') ? old : found; });
    collect();
    const observer = new MutationObserver(collect);
    observer.observe(holder.current!, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [body]);
  useEffect(() => {
    const scroller = holder.current!.closest('main')!;
    const onScroll = () => {
      const now = headings().findLastIndex((h) => h.getBoundingClientRect().top < scroller.getBoundingClientRect().top + 140);
      setActive(Math.max(0, now));
      if (now > 0) { localStorage.setItem(key, String(now)); setResume(0); }
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => scroller.removeEventListener('scroll', onScroll);
  }, [key]);
  const jump = (i: number) => {
    const heading = headings()[i];
    heading?.closest('.part')?.querySelector<HTMLElement>(':scope > .fold[aria-expanded="false"]')?.click();
    heading?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
  };

  return (
    <div className="notes">
      <div ref={holder}>
        {resume > 0 && sections[resume] && <p className="notice">You stopped at "{sections[resume]}". <button type="button" className="link" onClick={() => { jump(resume); setResume(0); }}>Continue there</button></p>}
        <Markdown text={body} folds />
        {children}
      </div>
      <nav className="outline" aria-label="In this lesson"><ol>{sections.map((s, i) => <li key={i}><button type="button" aria-current={i === active ? 'true' : undefined} onClick={() => jump(i)}>{s}</button></li>)}</ol></nav>
    </div>
  );
}
