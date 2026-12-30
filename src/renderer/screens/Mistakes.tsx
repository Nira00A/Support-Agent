import { useState } from 'react';
import type { Mistake, MistakeSource } from '../../shared/career.ts';
import { formatDay, localDay } from '../../shared/dates.ts';
import { REVIEW_STEPS } from '../../shared/scoring.ts';
import type { Rating } from '../../shared/types.ts';
import { Markdown } from '../components/LazyMarkdown.tsx';
import { Dialog, Empty, Inline, PageHead, Tabs } from '../components/ui.tsx';
import { call, content, swap, useAction, useAutosave, useCall } from '../lib.ts';

const FROM: Record<MistakeSource, string> = { question: 'Interview question', quiz: 'Lesson quiz', interview: 'Interview round', 'take-home': 'Take-home', own: 'Added by you' };
const OPEN: Record<MistakeSource, string> = { question: 'Answer it again', quiz: 'Open the lesson', interview: 'Open the round', 'take-home': 'Open the take-home', own: '' };
type View = 'due' | 'open' | 'fixed';

export function Mistakes({ view }: { view: string }) {
  const { data } = useCall('mistakes.list');
  const [adding, setAdding] = useState(false);
  const [topic, setTopic] = useState('');
  if (!data) return null;
  const today = localDay();
  const parts: Record<View, Mistake[]> = {
    due: data.filter((m) => !m.fixed && m.due !== null && m.due <= today),
    open: data.filter((m) => !m.fixed && (m.due === null || m.due > today)),
    fixed: data.filter((m) => m.fixed),
  };
  const on: View = view === 'open' || view === 'fixed' || view === 'due' ? view : parts.due.length ? 'due' : 'open';
  const { topics } = content().index;
  const weakest = topics.map((t) => ({ ...t, count: data.filter((m) => m.topic === t.id && !m.fixed).length })).filter((t) => t.count > 0).sort((a, b) => b.count - a.count);
  const shown = parts[on].filter((m) => !topic || m.topic === topic);
  return (
    <div className="page">
      <PageHead title="Mistakes" detail={`What went wrong comes back after ${REVIEW_STEPS.join(', ')} days, until you get it right each time.`}><button type="button" className="primary" onClick={() => setAdding(true)}>Add a weak point</button></PageHead>
      <div className="with-side">
        <div>
          <Tabs label="Mistakes" value={on} onChange={(v) => swap(`mistakes/${v}`)} tabs={[{ id: 'due', label: `To go over (${parts.due.length})` }, { id: 'open', label: `Coming later (${parts.open.length})` }, { id: 'fixed', label: `Fixed (${parts.fixed.length})` }]} />
          {shown.length === 0 && <Empty>{data.length === 0 ? 'No mistakes yet. Missed quiz answers, shaky questions and interview gaps are collected here by themselves.' : on === 'due' ? 'Nothing left for today.' : on === 'open' ? 'Nothing is waiting.' : 'Nothing is fixed yet. It takes four right answers in a row.'}</Empty>}
          <div className="stack">{shown.map((m) => <Entry key={m.id} item={m} />)}</div>
        </div>
        <aside className="card">
          <h2>Weakest topics</h2>
          {weakest.length === 0 ? <p className="muted">No open weak points.</p> : <ul className="plain topic-list">{weakest.slice(0, 10).map((t) => <li key={t.id}><button type="button" className="chat-link" aria-pressed={topic === t.id} onClick={() => setTopic(topic === t.id ? '' : t.id)}><span>{t.title}</span><small className="muted">{t.count}</small></button></li>)}</ul>}
          {topic && <button type="button" className="quiet" onClick={() => setTopic('')}>Show every topic</button>}
        </aside>
      </div>
      {adding && <Add onClose={() => setAdding(false)} />}
    </div>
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
