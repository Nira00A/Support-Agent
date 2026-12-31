import { useState } from 'react';
import type { Mistake, MistakeSource } from '../../shared/career.ts';
import { formatDay, localDay } from '../../shared/dates.ts';
import { AGAIN_DAYS, REVIEW_STEPS } from '../../shared/scoring.ts';
import { AGAIN_KINDS, type AgainKind, type Rating, type StackItem } from '../../shared/types.ts';
import { Markdown } from '../components/LazyMarkdown.tsx';
import { AgainSelect, Dialog, Empty, Inline, PageHead, Tabs } from '../components/ui.tsx';
import { call, content, keep, swap, toast, useAction, useAutosave, useCall, useKept } from '../lib.ts';

const FROM: Record<MistakeSource, string> = { question: 'Interview question', quiz: 'Lesson quiz', interview: 'Interview round', 'take-home': 'Take-home', own: 'Added by you' };
const OPEN: Record<MistakeSource, string> = { question: 'Answer it again', quiz: 'Open the lesson', interview: 'Open the round', 'take-home': 'Open the take-home', own: '' };
type View = 'again' | 'open' | 'fixed';

/** One place for everything to come back to: what the owner starred, and what went wrong. */
export function Mistakes({ view }: { view: string }) {
  const { data } = useCall('mistakes.list');
  const { data: stack } = useCall('stars.stack');
  const [adding, setAdding] = useState(false);
  const [topic, setTopic] = useState('');
  if (!data || !stack) return null;
  const today = localDay();
  const isDue = (m: Mistake) => m.due !== null && m.due <= today;
  const open = data.filter((m) => !m.fixed).sort((a, b) => Number(isDue(b)) - Number(isDue(a)));
  const fixed = data.filter((m) => m.fixed);
  const on: View = view === 'again' || view === 'fixed' || view === 'open' ? view : stack.length === 0 && open.length > 0 ? 'open' : 'again';
  const topics = content().index.topics.filter((t) => open.some((m) => m.topic === t.id));
  const shown = (on === 'fixed' ? fixed : open).filter((m) => on === 'fixed' || !topic || m.topic === topic);
  return (
    <div className="page narrow-list">
      <PageHead title="Starred and mistakes" detail={on === 'again' ? `Star anything you want to do again. It comes back after ${AGAIN_DAYS} days, or when you choose.` : `What went wrong comes back after ${REVIEW_STEPS.join(', ')} days, until you get it right each time.`}>{on !== 'again' && <button type="button" onClick={() => setAdding(true)}>Add a weak point</button>}</PageHead>
      <Tabs label="Starred and mistakes" value={on} onChange={(v) => swap(`mistakes/${v}`)} tabs={[{ id: 'again', label: `Do again (${stack.length})`, icon: 'star' }, { id: 'open', label: `Mistakes (${open.length})` }, { id: 'fixed', label: `Fixed (${fixed.length})` }]} />
      {on === 'again' ? <Again stack={stack} /> : (
        <>
          {on === 'open' && topics.length > 1 && <div className="search-line"><select aria-label="Topic" value={topic} onChange={(e) => setTopic(e.target.value)}><option value="">All topics</option>{topics.map((t) => <option key={t.id} value={t.id}>{t.title} ({open.filter((m) => m.topic === t.id).length})</option>)}</select></div>}
          {shown.length === 0 && <Empty>{on === 'fixed' ? 'Nothing is fixed yet. It takes four right answers in a row.' : 'No mistakes yet. Missed quiz answers, shaky questions and interview gaps are collected here by themselves.'}</Empty>}
          <div className="stack">{shown.map((m) => <Entry key={m.id} item={m} />)}</div>
        </>
      )}
      {adding && <Add onClose={() => setAdding(false)} />}
    </div>
  );
}

const KINDS: Record<AgainKind, string> = { question: 'Question', leetcode: 'LeetCode', exercise: 'Exercise', quiz: 'Quiz question', lesson: 'Lesson' };

function Again({ stack }: { stack: StackItem[] }) {
  const [kind, setKind] = useKept<AgainKind | ''>('again-kind', '');
  const today = localDay();
  const kinds = AGAIN_KINDS.filter((k) => stack.some((i) => i.kind === k));
  const list = stack.filter((i) => !kinds.includes(kind as AgainKind) || i.kind === kind);
  if (stack.length === 0) return <Empty>Nothing is starred. Press the star on a question, LeetCode problem, exercise, quiz question or lesson, and it waits here until it is time to do it again.</Empty>;
  const parts: [string, StackItem[]][] = [['Do again now', list.filter((i) => i.due !== null && i.due <= today)], ['Coming back', list.filter((i) => i.due !== null && i.due > today)], ['Any time', list.filter((i) => i.due === null)]];
  return (
    <>
      {kinds.length > 1 && <div className="chips" role="group" aria-label="Kind"><button type="button" className="chip" aria-pressed={!kinds.includes(kind as AgainKind)} onClick={() => setKind('')}>Everything</button>{kinds.map((k) => <button key={k} type="button" className="chip" aria-pressed={kind === k} onClick={() => setKind(k)}>{KINDS[k]} {stack.filter((i) => i.kind === k).length}</button>)}</div>}
      {parts.map(([name, items]) => items.length > 0 && (
        <section key={name} className="again" aria-label={name}>
          <h2>{name}</h2>
          <ul className="rows">{items.map((i) => <AgainRow key={i.kind + i.ref} item={i} />)}</ul>
        </section>
      ))}
    </>
  );
}

function AgainRow({ item: i }: { item: StackItem }) {
  const set = useAction('stars.set');
  return (
    <li>
      <a href={`#/${i.route}`} onClick={() => { if (i.kind === 'quiz') keep(`lesson-tab:${i.route.slice(7)}`, 'quiz'); }}><span><Inline text={i.title} /><small className="muted">{KINDS[i.kind]}{i.detail && `, ${i.detail}`}</small></span></a>
      <AgainSelect kind={i.kind} id={i.ref} />
      <button type="button" aria-label={`Done with ${i.title}`} onClick={() => set.mutate({ kind: i.kind, ref: i.ref, on: false }, { onSuccess: () => toast('Done. The star is removed.') })}>Done</button>
    </li>
  );
}

function Entry({ item: m }: { item: Mistake }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(m.note);
  const { status } = useAutosave(note, 'Your note', (text) => call('mistakes.note', { id: m.id, text }));
  const rate = useAction('mistakes.rate');
  const remove = useAction('mistakes.remove');
  const topic = content().index.topics.find((t) => t.id === m.topic)?.title;
  const due = !m.fixed && m.due !== null && m.due <= localDay();
  const buttons: [Rating, string][] = [['missed', 'Still wrong'], ['shaky', 'Almost'], ['solid', 'Got it']];
  return (
    <article className="card mistake">
      <header className="section-head"><h2><Inline text={m.title} /></h2><Steps step={m.step} fixed={m.fixed} /></header>
      <p className="facts"><span>{FROM[m.source]}</span>{topic && <span>{topic}</span>}<span className={due ? 'soon' : undefined}>{m.fixed ? 'Fixed' : due ? 'Go over it today' : `Back on ${formatDay(m.due!, { day: 'numeric', month: 'short' })}`}</span></p>
      {m.gap && (due && !open ? <button type="button" onClick={() => setOpen(true)}>Say it from memory, then show it</button> : <div className="gap"><Markdown text={m.gap} /></div>)}
      <label className="note-line"><span className="label">How I will remember it</span><textarea className="short" value={note} placeholder="In your own words" onChange={(e) => setNote(e.target.value)} />{status !== 'Saved' && <small className="muted">{status}</small>}</label>
      <div className="actions">
        {m.source !== 'own' && <a className="button" href={`#/${m.route}`}>{OPEN[m.source]}</a>}
        {due && m.source !== 'question' && <span className="choice" role="group" aria-label={`How well do you know ${m.title}`}>{buttons.map(([rating, label]) => <button key={rating} type="button" onClick={() => rate.mutate({ id: m.id, rating })}>{label}</button>)}</span>}
        <button type="button" className="quiet push" onClick={() => remove.mutate(m.id)}>Remove</button>
      </div>
    </article>
  );
}

const Steps = ({ step, fixed }: { step: number; fixed: boolean }) => <span className="steps-done" role="img" aria-label={fixed ? 'Fixed' : `Right ${step} of ${REVIEW_STEPS.length} times`}>{REVIEW_STEPS.map((days, i) => <i key={days} className={fixed || i < step ? 'on' : undefined} />)}</span>;

function Add({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('');
  const [gap, setGap] = useState('');
  const add = useAction('mistakes.add', () => { onClose(); });
  return (
    <Dialog title="Add a weak point" onClose={onClose}>
      <form className="fields" onSubmit={(e) => { e.preventDefault(); add.mutate({ title, topic, gap }); }}>
        <label>What is it?<input autoFocus required maxLength={300} value={title} placeholder="Mixing up precision and recall" onChange={(e) => setTitle(e.target.value)} /></label>
        <label>Topic<select value={topic} onChange={(e) => setTopic(e.target.value)}><option value="">No topic</option>{content().index.topics.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
        <label>What is right?<textarea value={gap} onChange={(e) => setGap(e.target.value)} /></label>
        <div className="actions"><button type="submit" className="primary" disabled={!title.trim() || add.isPending}>Add</button><span className="muted">It comes back tomorrow.</span></div>
      </form>
    </Dialog>
  );
}
