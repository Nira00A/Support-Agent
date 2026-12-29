import { lazy, Suspense, useMemo, useRef, useState } from 'react';
import type { QuestionMeta, Rating } from '../../shared/types.ts';
import { DailyBanner } from '../components/DailyBanner.tsx';
import { Icon, type IconName } from '../components/marks.tsx';
import { NotePanel } from '../components/NotePanel.tsx';
import { QuestionCard } from '../components/QuestionCard.tsx';
import { SideColumn } from '../components/SideColumn.tsx';
import { Confirm, Empty, Inline, PageHead, Pill, StarButton, Tabs } from '../components/ui.tsx';
import { content, DIFFICULTY, duration, go, goBack, nextInQueue, plural, setQueue, swap, toast, useAction, useCall, useKept } from '../lib.ts';

const ProblemForm = lazy(async () => ({ default: (await import('../components/ProblemForm.tsx')).ProblemForm }));
const Network = lazy(async () => ({ default: (await import('../components/Network.tsx')).Network }));

const TABS = [
  { id: 'you', label: 'For you', icon: 'you' }, { id: 'all', label: 'All', icon: 'all' }, { id: 'design', label: 'Design', icon: 'design' }, { id: 'exercises', label: 'Exercises', icon: 'lab' },
  { id: 'math', label: 'Math', icon: 'sum' }, { id: 'intuition', label: 'Intuition', icon: 'bulb' }, { id: 'network', label: 'Prereq network', icon: 'network' },
] as const satisfies readonly { id: string; label: string; icon: IconName }[];
type Tab = (typeof TABS)[number]['id'];
const IN_TAB: Record<Exclude<Tab, 'exercises' | 'network'>, (q: QuestionMeta) => boolean> = {
  you: () => true, all: () => true,
  design: (q) => q.kind === 'design' || q.topic === 'system-design',
  math: (q) => q.topic === 'math-classical-ml' || q.kind === 'estimate',
  intuition: (q) => q.kind === 'concept' || q.kind === 'tradeoff',
};

export function Practice({ view }: { view: string }) {
  const [writing, setWriting] = useState(false);
  const [find, setFind] = useKept<Find>('q-find', { query: '', topic: '', unsolved: false });
  const [page, setPage] = useKept('q-page', 0);
  const { data: lists } = useCall('playlists.list');
  const list = view.startsWith('list-') ? lists?.find((l) => l.id === Number(view.slice(5))) : undefined;
  const tab = TABS.find((t) => t.id === view)?.id ?? 'all';
  if (view === 'reviews') return <Reviews />;
  if (view.startsWith('list-')) return list ? <PlaylistPage key={list.id} id={list.id} /> : lists ? <div className="page"><PageHead title="Not found" back="practice" detail="That playlist was deleted." /></div> : null;
  return (
    <div className="page">
      <PageHead title={tab === 'exercises' ? 'Exercises' : tab === 'network' ? 'Prereq network' : 'Questions'}><button type="button" onClick={() => setWriting(true)}><Icon name="plus" />New problems</button></PageHead>
      <Tabs label="Questions" value={tab} tabs={TABS} onChange={(id) => { setPage(0); swap(id === 'all' ? 'practice' : `practice/${id}`); }} panel="practice-panel" />
      <div id="practice-panel" role="tabpanel">
        {tab === 'network' ? <Suspense><Network /></Suspense> : (
          <>
            {tab !== 'exercises' && <SearchLine find={find} onChange={(c) => { setFind({ ...find, ...c }); setPage(0); }} />}
            {tab !== 'exercises' && <DailyBanner />}
            <div className="with-side"><div className="stack">{tab === 'exercises' ? <Exercises /> : <Questions tab={tab} find={find} page={page} setPage={setPage} />}<FootCards /></div><SideColumn /></div>
          </>
        )}
      </div>
      {writing && <Suspense><ProblemForm onClose={() => setWriting(false)} /></Suspense>}
    </div>
  );
}

// ---------- The table ----------

const PAGE = 25;
const SORTS = { order: 'Sort by order', easy: 'Easiest first', hard: 'Hardest first', short: 'Shortest first', title: 'By title' } as const;
type Sort = keyof typeof SORTS;

interface Find { query: string; topic: string; unsolved: boolean }

function SearchLine({ find: { query, topic, unsolved }, onChange }: { find: Find; onChange: (changes: Partial<Find>) => void }) {
  const { index } = content();
  const topics = index.topics.filter((t) => index.questions.some((q) => q.topic === t.id));
  return (
    <div className="search-line" role="search">
      <input type="search" aria-label="Search questions" value={query} placeholder="Search by title or topic" onChange={(e) => onChange({ query: e.target.value })} />
      <select aria-label="Topic" value={topic} onChange={(e) => onChange({ topic: e.target.value })}><option value="">All topics</option>{topics.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select>
      <button type="button" aria-pressed={unsolved} title="Hide questions you answered solidly" onClick={() => onChange({ unsolved: !unsolved })}>Unsolved</button>
    </div>
  );
}

function Questions({ tab, find: { query, topic, unsolved }, page, setPage }: { tab: Exclude<Tab, 'exercises' | 'network'>; find: Find; page: number; setPage: (page: number) => void }) {
  const [sort, setSort] = useKept<Sort>('q-sort', 'order');
  const [level, setLevel] = useKept<string>('q-level', '');
  const [starred, setStarred] = useKept('q-starred', false);
  const [mine, setMine] = useKept('q-role', false);
  const [claude, setClaude] = useKept('q-claude', false);
  const { data: ratings } = useCall('progress.ratings');
  const { data: due } = useCall('progress.reviews');
  const { data: stars } = useCall('stars.list', 'question');
  const { data: strengths } = useCall('progress.strengths');
  const { data: settings } = useCall('settings.get');
  const { questions, topics } = content().index;
  const list = useMemo(() => {
    if (!ratings || !due || !stars || !strengths || !settings) return null;
    const names = new Map(topics.map((t) => [t.id, t.title.toLowerCase()]));
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const roleTopics = new Set([...strengths.map((s) => s.topic), 'scenarios']);
    const forRole = (q: QuestionMeta) => roleTopics.has(q.topic) && (q.roles.length === 0 || q.roles.includes(settings.role)) && q.level <= settings.maxLevel;
    const inTab = IN_TAB[tab];
    const starSet = new Set(stars);
    const numbered = questions.map((q, i) => ({ q, n: i + 1 })).filter(({ q }) => inTab(q) && (!topic || q.topic === topic) && (!unsolved || ratings[q.id] !== 'solid') && (!level || DIFFICULTY[q.level] === level)
      && (!starred || starSet.has(q.id)) && (!claude || q.origin === 'claude') && ((!mine && tab !== 'you') || forRole(q)) && words.every((w) => q.title.toLowerCase().includes(w) || names.get(q.topic)?.includes(w)));
    if (sort !== 'order') numbered.sort((a, b) => (sort === 'easy' ? a.q.level - b.q.level : sort === 'hard' ? b.q.level - a.q.level : sort === 'short' ? a.q.minutes - b.q.minutes : a.q.title.localeCompare(b.q.title)));
    else if (tab === 'you') {
      // What needs work first: due reviews, weak answers, then new questions in the weakest topics.
      const dueSet = new Set(due);
      const solid = new Map(strengths.map((s) => [s.topic, s.solid ?? 0.5]));
      const rank = ({ q }: { q: QuestionMeta }) => (dueSet.has(q.id) ? 0 : ratings[q.id] === 'missed' ? 1 : ratings[q.id] === 'shaky' ? 2 : ratings[q.id] ? 9 : 3 + (solid.get(q.topic) ?? 0.5) + q.level / 10);
      numbered.sort((a, b) => rank(a) - rank(b));
    }
    return numbered;
  }, [ratings, due, stars, strengths, settings, questions, topics, tab, query, topic, unsolved, sort, level, starred, mine, claude]);
  if (!list) return <div className="table-wait" aria-busy="true" />;
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const at = Math.min(page, pages - 1);
  const first = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(0); };
  const open = (id: string) => { setQueue(list.map((x) => x.q.id)); go(`question/${id}`); };

  return (
    <>
      <div className="card filters">
        <div>
          <select aria-label="Sort" value={sort} onChange={(e) => first(setSort)(e.target.value as Sort)}>{Object.entries(SORTS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select>
          {tab !== 'you' && <button type="button" aria-pressed={mine} onClick={() => first(setMine)(!mine)}>For my role</button>}
          <button type="button" disabled={list.length === 0} onClick={() => open(list[Math.floor(Math.random() * list.length)]!.q.id)}><Icon name="random" />Random</button>
          <span className="muted">{plural(list.length, 'question')}</span>
        </div>
        <div className="chips">
          <button type="button" className="chip" aria-pressed={starred} onClick={() => first(setStarred)(!starred)}><Icon name="star" size={13} />Starred</button>
          {(['easy', 'medium', 'hard'] as const).map((d) => <button key={d} type="button" className={`chip ${d}`} aria-pressed={level === d} onClick={() => first(setLevel)(level === d ? '' : d)}><i className="bead" />{d[0]!.toUpperCase() + d.slice(1)}</button>)}
          <button type="button" className="chip" aria-pressed={claude} onClick={() => first(setClaude)(!claude)}>Written by Claude</button>
        </div>
      </div>
      {list.length === 0 ? <Empty>{claude ? 'Claude has written nothing here yet. Use "New problems" above, or ask in the chat.' : 'No questions match. Clear a filter or change the search.'}</Empty> : (
        <table className="questions">
          <colgroup><col style={{ width: 60 }} /><col /><col style={{ width: 116 }} /><col style={{ width: 210 }} /><col style={{ width: 124 }} /></colgroup>
          <thead><tr><th scope="col">#</th><th scope="col">Title</th><th scope="col">Difficulty</th><th scope="col">Topic</th><th scope="col">Status</th></tr></thead>
          <tbody>
            {list.slice(at * PAGE, (at + 1) * PAGE).map(({ q, n }) => (
              <tr key={q.id} onClick={() => open(q.id)}>
                <td className="muted">{n}</td><td><a href={`#/question/${q.id}`} title={q.title} onClick={(e) => { e.preventDefault(); e.stopPropagation(); open(q.id); }}><Inline text={q.title} /></a></td><td><Pill level={q.level} /></td><td className="muted">{topics.find((t) => t.id === q.topic)?.title}</td>
                <td><Status rating={ratings![q.id]} due={due!.includes(q.id)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {pages > 1 && <Pages at={at} pages={pages} onPick={setPage} />}
    </>
  );
}

function Pages({ at, pages, onPick }: { at: number; pages: number; onPick: (page: number) => void }) {
  const near = [...new Set([0, at - 1, at, at + 1, pages - 1])].filter((p) => p >= 0 && p < pages).sort((a, b) => a - b);
  return (
    <nav className="pages" aria-label="Pages">
      <button type="button" disabled={at === 0} onClick={() => onPick(at - 1)}><Icon name="left" />Previous</button>
      {near.map((p, i) => <span key={p}>{i > 0 && p - near[i - 1]! > 1 && <i>…</i>}<button type="button" aria-current={p === at ? 'page' : undefined} aria-label={`Page ${p + 1}`} onClick={() => onPick(p)}>{p + 1}</button></span>)}
      <button type="button" disabled={at === pages - 1} onClick={() => onPick(at + 1)}>Next<Icon name="right" /></button>
    </nav>
  );
}

function Status({ rating, due }: { rating: Rating | undefined; due: boolean }) {
  if (due) return <span className="rated due">Review due</span>;
  if (!rating) return null;
  return <span className={`rated ${rating}`}>{rating === 'solid' && <Icon name="check" size={14} />}{rating[0]!.toUpperCase() + rating.slice(1)}</span>;
}

function FootCards() {
  return (
    <div className="foot-cards">
      {([['Learning path', 'Your role, level by level', 'roadmap'], ['LeetCode', 'NeetCode 150 and Blind 75', 'leetcode'], ['Hackathons', 'Open now, with deadlines', 'hackathons'], ['Calendar', 'What runs from when to when', 'calendar']] as const).map(([name, text, path]) => <a key={path} href={`#/${path}`}><b>{name}</b><span>{text}</span></a>)}
    </div>
  );
}

// ---------- Exercises, reviews, playlists ----------

function Exercises() {
  const { data: passed } = useCall('exercises.passed');
  const [level, setLevel] = useKept('ex-level', '');
  if (!passed) return null;
  const { exercises, questions } = content().index;
  const written = questions.filter((q) => q.coding).map((q) => ({ id: q.id, title: q.title, difficulty: DIFFICULTY[q.level] as string, minutes: q.minutes, route: `question/${q.id}`, by: 'Claude' }));
  const all = [...written, ...exercises.map((e) => ({ ...e, route: `exercise/${e.id}`, by: 'Curriculum' }))];
  const list = all.filter((e) => !level || e.difficulty === level);
  return (
    <>
      <div className="card filters"><div><span>Python problems you solve in your own editor.</span><span className="muted">{all.filter((e) => passed.includes(e.id)).length} of {all.length} solved</span></div>
        <div className="chips">{(['easy', 'medium', 'hard'] as const).map((d) => <button key={d} type="button" className={`chip ${d}`} aria-pressed={level === d} onClick={() => setLevel(level === d ? '' : d)}><i className="bead" />{d[0]!.toUpperCase() + d.slice(1)}</button>)}</div></div>
      <table className="questions">
        <colgroup><col /><col style={{ width: 116 }} /><col style={{ width: 100 }} /><col style={{ width: 120 }} /><col style={{ width: 110 }} /></colgroup>
        <thead><tr><th scope="col">Title</th><th scope="col">Difficulty</th><th scope="col">Time</th><th scope="col">From</th><th scope="col">Status</th></tr></thead>
        <tbody>{list.map((e) => <tr key={e.id} onClick={() => go(e.route)}><td><a href={`#/${e.route}`} onClick={(x) => x.stopPropagation()}>{e.title}</a></td><td><Pill level={e.difficulty as 'easy'} /></td><td className="muted">{duration(e.minutes)}</td><td className="muted">{e.by}</td><td>{passed.includes(e.id) && <span className="rated solid"><Icon name="check" size={14} />Solved</span>}</td></tr>)}</tbody>
      </table>
    </>
  );
}

function Reviews() {
  const { data: due } = useCall('progress.reviews');
  const { data: leet } = useCall('leetcode.state');
  const { data: ratings } = useCall('progress.ratings');
  const { data: problems } = useCall('leetcode.problems');
  if (!due || !leet || !ratings || !problems) return null;
  const questions = due.map((id) => content().questions.get(id)).filter((q) => q !== undefined);
  const total = questions.length + leet.due.length;
  return (
    <div className="page">
      <PageHead title="Reviews" detail={total ? `${plural(total, 'review')} due today` : 'Nothing is due today'}>{questions[0] && <button type="button" className="primary" onClick={() => { setQueue(questions.map((q) => q.id)); go(`question/${questions[0]!.id}`); }}>Start reviewing</button>}</PageHead>
      <div className="with-side"><div className="stack">
        {total === 0 && <Empty>Questions you rate missed or shaky come back here after 1, 3, 7 and 21 days. So do LeetCode problems.</Empty>}
        {questions.length > 0 && <QuestionRows list={questions} ratings={ratings} />}
        {leet.due.length > 0 && <section><h2>LeetCode</h2><ul className="rows">{leet.due.map((slug) => <li key={slug}><a href={`#/leetcode/${slug}`}><span>{problems.find((p) => p.slug === slug)?.title ?? leet.solved.find((s) => s.slug === slug)?.title ?? slug}</span><span className="muted">Solve it again</span></a></li>)}</ul></section>}
      </div><SideColumn /></div>
    </div>
  );
}

function QuestionRows({ list, ratings, onRemove }: { list: QuestionMeta[]; ratings: Record<string, Rating>; onRemove?: (id: string) => void }) {
  return <ul className="rows">{list.map((q) => <li key={q.id}><a href={`#/question/${q.id}`} onClick={() => setQueue(list.map((x) => x.id))}><span><Inline text={q.title} /></span><Status rating={ratings[q.id]} due={false} /><Pill level={q.level} /></a>{onRemove && <button type="button" className="icon-button" aria-label={`Remove ${q.title}`} onClick={() => onRemove(q.id)}><Icon name="close" size={14} /></button>}</li>)}</ul>;
}

function PlaylistPage({ id }: { id: number }) {
  const { data: lists } = useCall('playlists.list');
  const { data: ratings } = useCall('progress.ratings');
  const list = lists?.find((l) => l.id === id);
  const [query, setQuery] = useState('');
  const [removing, setRemoving] = useState(false);
  const save = useAction('playlists.save');
  const remove = useAction('playlists.remove', () => goBack('practice'));
  if (!list || !ratings) return null;
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length ? content().index.questions.filter((q) => !list.questions.includes(q.id) && words.every((w) => q.title.toLowerCase().includes(w) || q.topic.includes(w))).slice(0, 12) : [];
  const questions = list.questions.map((q) => content().questions.get(q)).filter((q) => q !== undefined);
  return (
    <div className="page">
      <PageHead title={list.title} back="practice" detail={`${questions.filter((q) => q.id in ratings).length} of ${plural(questions.length, 'question')} answered`}><button type="button" onClick={() => setRemoving(true)}>Delete playlist</button></PageHead>
      <div className="with-side"><div className="stack">
        <input type="search" aria-label="Find questions to add" value={query} placeholder="Find questions to add" onChange={(e) => setQuery(e.target.value)} />
        {hits.length > 0 && <ul className="rows">{hits.map((q) => <li key={q.id}><span><Inline text={q.title} /></span><Pill level={q.level} /><button type="button" onClick={() => save.mutate({ id, title: list.title, questions: [...list.questions, q.id] })}>Add</button></li>)}</ul>}
        {questions.length ? <QuestionRows list={questions} ratings={ratings} onRemove={(q) => save.mutate({ id, title: list.title, questions: list.questions.filter((x) => x !== q) })} /> : <Empty>Search above, or use "Add to playlist" on any question.</Empty>}
      </div><SideColumn /></div>
      {removing && <Confirm title={`Delete ${list.title}?`} text="The questions and your answers stay." action="Delete playlist" onConfirm={() => remove.mutate(id)} onClose={() => setRemoving(false)} />}
    </div>
  );
}

// ---------- One question ----------

export function QuestionScreen({ id }: { id: string }) {
  const { data: today } = useCall('today.get');
  const { data: lists } = useCall('playlists.list');
  const [rated, setRated] = useState(false);
  const [removing, setRemoving] = useState(false);
  const save = useAction('playlists.save', () => toast('Added to the playlist'));
  const remove = useAction('problems.remove', () => { toast('Problem deleted'); goBack('practice'); });
  const top = useRef<HTMLDivElement>(null);
  const question = content().questions.get(id);
  if (!question) return null;
  const planned = today?.items.find((i) => ['review', 'question', 'daily'].includes(i.kind) && !i.done && i.id !== id)?.id;
  const queued = nextInQueue(id);
  const next = queued ?? planned;
  const taught = question.lessons.map((l) => content().lessons.get(l)).filter((l) => l !== undefined);
  return (
    <div ref={top} className="page">
      <PageHead title={<Inline text={question.title} />} back="practice">
        <StarButton kind="question" id={id} />
        {lists && lists.length > 0 && <select aria-label="Add to playlist" value="" onChange={(e) => { const l = lists.find((x) => x.id === Number(e.target.value)); if (l) save.mutate({ id: l.id, title: l.title, questions: [...l.questions, id] }); }}><option value="">Add to playlist</option>{lists.map((l) => <option key={l.id} value={l.id} disabled={l.questions.includes(id)}>{l.title}</option>)}</select>}
        {question.origin === 'claude' && <button type="button" onClick={() => setRemoving(true)}>Delete</button>}
      </PageHead>
      <div className="with-note">
        <div className="stack">
          <QuestionCard id={id} onRated={() => setRated(true)} />
          <div className="actions">{next && <a className={rated ? 'button primary' : 'button'} href={`#/question/${next}`}>{queued ? 'Next question' : "Next in today's plan"}</a>}{rated && <a className="button" href="#/today">Go to Today</a>}</div>
          {taught.length > 0 && <p className="hint">Taught in {taught.map((l, i) => <span key={l.id}>{i > 0 && ', '}<a href={`#/lesson/${l.id}`}>{l.title}</a></span>)}</p>}
        </div>
        <NotePanel item={`question/${id}`} title={question.title.replaceAll('`', '')} />
      </div>
      {removing && <Confirm title="Delete this problem?" text="Claude wrote it for you. Your answers to it stay in your activity." action="Delete problem" onConfirm={() => remove.mutate(id)} onClose={() => setRemoving(false)} />}
    </div>
  );
}
