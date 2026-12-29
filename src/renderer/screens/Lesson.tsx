import { useEffect, useRef, useState } from 'react';
import { Markdown } from '../components/Markdown.tsx';
import { QuestionCard } from '../components/QuestionCard.tsx';
import { Quiz } from '../components/Quiz.tsx';
import { Star } from '../components/ui.tsx';
import { content, duration, toast, useAction, useCall } from '../lib.ts';

type Tab = 'notes' | 'quiz' | 'questions';

export function Lesson({ id }: { id: string }) {
  const lesson = content().lessons.get(id)!;
  const phase = content().index.phases.find((p) => p.number === lesson.phase);
  const { data, error } = useCall('content.lesson', id);
  const { data: progress } = useCall('progress.lesson', id);
  const [tab, setTab] = useState<Tab>('notes');
  const read = useAction('progress.read', () => { toast('Notes star earned'); setTab(lesson.hasQuiz ? 'quiz' : 'questions'); });
  const known = useAction('progress.known');
  const head = useRef<HTMLElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    head.current?.scrollIntoView();
  }, [tab]);

  const wasComplete = useRef<boolean | undefined>(undefined);
  useEffect(() => {
    if (!progress) return;
    if (wasComplete.current === false && progress.completed) toast(`Level complete: ${lesson.title}`);
    wasComplete.current = progress.completed;
  }, [progress, lesson.title]);

  if (error) throw error;
  if (!data || !progress) return null;
  const quizPassed = Boolean(progress.bestQuiz && progress.bestQuiz.score / progress.bestQuiz.total >= 0.8);
  const exercises = content().index.exercises.filter((e) => e.lesson === id || lesson.exercises.includes(e.id));
  const tabs: { id: Tab; label: string; on: boolean }[] = [
    { id: 'notes', label: 'Notes', on: progress.read },
    ...(data.quiz ? [{ id: 'quiz' as const, label: 'Quiz', on: quizPassed }] : []),
    { id: 'questions', label: `Interview questions ${progress.answered.length}/${data.questions.length}`, on: progress.answered.length >= data.questions.length },
  ];

  return (
    <div className="page lesson">
      <header ref={head} className="page-head">
        <p className="muted">{phase?.title}, lesson {lesson.number}</p>
        <h1>{lesson.title}</h1>
        <Markdown text={lesson.summary} />
        <div className="actions">
          <span className="muted">{duration(lesson.minutes)}</span>
          {progress.completed ? <span className="good">Complete</span> : <label className="check"><input type="checkbox" checked={progress.known} onChange={(e) => known.mutate({ id, known: e.target.checked })} />I already know this</label>}
        </div>
      </header>
      <div className="tabs" role="tablist" aria-label="Lesson parts">
        {tabs.map((t) => <button key={t.id} type="button" role="tab" id={`tab-${t.id}`} aria-selected={tab === t.id} aria-controls="panel" onClick={() => setTab(t.id)}><Star on={t.on} />{t.label}</button>)}
      </div>
      <div id="panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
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
        {tab === 'questions' && <div className="question-list"><p className="muted">Answer and rate all three to earn the star. Any rating counts, so be honest.</p>{data.questions.map((q) => <QuestionCard key={q} id={q} compact />)}</div>}
      </div>
    </div>
  );
}

/** The notes with an outline, and a way back to the section where reading stopped. */
function Notes({ id, body, children }: { id: string; body: string; children: React.ReactNode }) {
  const holder = useRef<HTMLDivElement>(null);
  const [sections, setSections] = useState<string[]>([]);
  const [active, setActive] = useState(0);
  const key = `place:${id}`;
  const [resume, setResume] = useState(() => Number(localStorage.getItem(key)) || 0);
  const headings = () => [...holder.current!.querySelectorAll<HTMLElement>('.prose h2')];

  useEffect(() => { setSections(headings().map((h) => h.textContent ?? '')); }, [body]);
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
  const jump = (i: number) => headings()[i]?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

  return (
    <div className="notes">
      <div ref={holder}>
        {resume > 0 && sections[resume] && <p className="notice">You stopped at "{sections[resume]}". <button type="button" className="link" onClick={() => { jump(resume); setResume(0); }}>Continue there</button></p>}
        <Markdown text={body} />
        {children}
      </div>
      <nav className="outline" aria-label="In this lesson"><ol>{sections.map((s, i) => <li key={i}><button type="button" aria-current={i === active ? 'true' : undefined} onClick={() => jump(i)}>{s}</button></li>)}</ol></nav>
    </div>
  );
}
