import { useEffect, useMemo, useState } from 'react';
import type { Sheet } from '../../shared/career.ts';
import { AGENTS } from '../../shared/types.ts';
import { Busy, NeedsAgent, useAgent } from '../components/AgentTask.tsx';
import { Markdown } from '../components/LazyMarkdown.tsx';
import { Icon } from '../components/marks.tsx';
import { Choice, Empty, Inline, PageHead } from '../components/ui.tsx';
import { content, swap, toast, useAction, useCall, useKept, useKey, useRunning } from '../lib.ts';

type Deck = 'stage' | 'done' | 'starred';
const MOST = 120;

/** One page for each lesson, for the last days before an interview. */
export function Revision({ view }: { view: string }) {
  const { data: settings } = useCall('settings.get');
  const { data: progress } = useCall('progress.all');
  const { data: stars } = useCall('stars.list', 'lesson');
  const [deck, setDeck] = useKept<Deck>('revision-deck', 'stage');
  const [stage, setStage] = useKept<number>('revision-stage', 0);
  const role = content().index.roles.find((r) => r.id === settings?.role);
  const lessons = useMemo(() => {
    if (!role || !progress || !stars) return null;
    const all = content().lessons;
    const ids = deck === 'stage' ? role.stages[stage]?.lessons ?? [] : deck === 'starred' ? stars : [...all.keys()].filter((id) => progress[id]?.completed);
    const list = ids.filter((id) => all.has(id)).slice(0, MOST);
    return view && all.has(view) && !list.includes(view) ? [view, ...list].slice(0, MOST) : list;
  }, [role, progress, stars, deck, stage, view]);
  if (!lessons || !role) return null;
  return (
    <div className="page revision">
      <PageHead title="Revision sheets" detail="Each lesson on one page. Read it, cover it, say it back." />
      <div className="deck-pick no-print">
        <Choice label="Lessons" value={deck} options={[{ value: 'stage', label: `Core of ${role.title}` }, { value: 'done', label: 'Finished lessons' }, { value: 'starred', label: 'Starred lessons' }]} onChange={(d) => { setDeck(d); swap('revision'); }} />
        {deck === 'stage' && <select aria-label="Part" value={stage} onChange={(e) => { setStage(Number(e.target.value)); swap('revision'); }}>{role.stages.map((s, i) => <option key={s.title} value={i}>{s.title}</option>)}</select>}
      </div>
      {lessons.length === 0 ? <Empty>{deck === 'done' ? 'No finished lessons yet.' : 'Star a lesson at the top of its page and it appears here.'}</Empty> : <Sheets key={lessons.join()} lessons={lessons} open={view || lessons[0]!} title={deck === 'stage' ? role.stages[stage]?.title ?? role.title : deck === 'done' ? 'Finished lessons' : 'Starred lessons'} />}
    </div>
  );
}

function Sheets({ lessons, open, title }: { lessons: string[]; open: string; title: string }) {
  const { data: sheets, error } = useCall('sheets.get', lessons);
  const [recall, setRecall] = useKept('revision-recall', false);
  const [printing, setPrinting] = useState<'one' | 'all' | null>(null);
  const save = useAction('sheets.savePdf', (file) => { setPrinting(null); if (file) toast(`Saved to ${file}`); });
  const at = Math.max(0, lessons.indexOf(open));
  const sheet = sheets?.[at];
  const move = (step: number) => { const next = lessons[at + step]; if (next) swap(`revision/${next}`); };
  const free = (e: KeyboardEvent) => !e.altKey && !e.ctrlKey && !e.metaKey && !(e.target as HTMLElement).closest('input, textarea, select, [role=log]');
  useKey((e) => e.key === 'ArrowRight' && free(e), () => move(1));
  useKey((e) => e.key === 'ArrowLeft' && free(e), () => move(-1));
  // The whole window is what gets printed, so every page has to be there, with its maths, before the PDF is made.
  useEffect(() => {
    if (!printing) return;
    let tries = 0;
    const timer = setInterval(() => {
      if (document.querySelector('.print-pages .waiting') && ++tries < 100) return;
      clearInterval(timer);
      for (const page of document.querySelectorAll<HTMLElement>('.print-pages .sheet')) fit(page);
      void document.fonts.ready.then(() => save.mutate(printing === 'all' ? title : sheet!.title, { onError: () => setPrinting(null) }));
    }, 100);
    return () => clearInterval(timer);
  }, [printing]);
  if (error) throw error;
  if (!sheets || !sheet) return null;
  return (
    <div className="with-side sheet-parts">
      <div className="no-print">
        <SheetPage sheet={sheet} recall={recall} key={sheet.lesson + recall} />
        <div className="actions pager"><button type="button" disabled={at === 0} onClick={() => move(-1)}><Icon name="left" />Previous</button><span className="muted">{at + 1} of {lessons.length}</span><button type="button" disabled={at === lessons.length - 1} onClick={() => move(1)}>Next<Icon name="right" /></button></div>
      </div>
      <aside className="stack no-print">
        <section className="card">
          <label className="check"><input type="checkbox" checked={recall} onChange={(e) => setRecall(e.target.checked)} />Ask me first</label>
          <div className="actions"><button type="button" disabled={printing !== null} onClick={() => setPrinting('one')}>Save as PDF</button><button type="button" disabled={printing !== null} onClick={() => setPrinting('all')}>{printing === 'all' ? 'Preparing' : `All ${lessons.length} as PDF`}</button></div>
        </section>
        <Improve sheet={sheet} />
        <section className="card"><h2>{title}</h2><ol className="plain sheet-list">{lessons.map((id, i) => <li key={id}><a href={`#/revision/${id}`} aria-current={i === at ? 'page' : undefined} onClick={(e) => { e.preventDefault(); swap(`revision/${id}`); }}>{content().lessons.get(id)!.title}</a></li>)}</ol></section>
      </aside>
      {printing && <div className="print-pages" aria-hidden="true">{(printing === 'all' ? sheets : [sheet]).map((s) => <SheetPage key={s.lesson} sheet={s} recall={false} />)}</div>}
    </div>
  );
}

/** Makes the text of a long sheet smaller until it fits on one A4 page. */
function fit(page: HTMLElement) {
  const most = page.offsetWidth * (297 / 210) - 2;
  let size = 10;
  while (page.scrollHeight > most && size > 6.5) { size -= 0.25; page.style.setProperty('--size', `${size}pt`); }
}

function Improve({ sheet }: { sheet: Sheet }) {
  const agent = useAgent();
  const write = useAction('sheets.write', () => toast('Sheet written'));
  const reset = useAction('sheets.reset');
  if (useRunning('sheets.write').some((r) => r.input === sheet.lesson)) return <section className="card"><Busy job="sheet">{agent.name} is reading the lesson and writing its page.</Busy></section>;
  return (
    <section className="card">
      <h2>{sheet.by === 'lesson' ? 'Taken from the lesson' : `Written by ${AGENTS[sheet.by].name}`}</h2>
      <p className="muted">{sheet.by === 'lesson' ? `${agent.name} can write a tighter page, with traps and an example.` : 'Check anything that surprises you against the lesson.'}</p>
      <NeedsAgent agent={agent} />
      <div className="actions"><button type="button" disabled={!agent.ready} onClick={() => write.mutate(sheet.lesson)}>{sheet.by === 'lesson' ? 'Write a better one' : 'Write it again'}</button>{sheet.by !== 'lesson' && <button type="button" className="quiet" onClick={() => reset.mutate(sheet.lesson)}>Back to the first</button>}</div>
      <p className="hint">{agent.cost}.</p>
    </section>
  );
}

/** Most lines are plain. The ones with a formula or bold words go through the full reader. */
const Words = ({ text }: { text: string }) => (/\$[^$]+\$|\*\*/.test(text) ? <Markdown text={text} /> : <Inline text={text} />);

function SheetPage({ sheet: s, recall }: { sheet: Sheet; recall: boolean }) {
  const [shown, setShown] = useState(!recall);
  const questions = s.recall.length > 0 && <section><h3>{recall && !shown ? 'Answer these out loud' : 'Check yourself'}</h3><ol className="recall">{s.recall.map((r) => <li key={r.question}><b><Inline text={r.question} /></b>{shown && <div className="told"><Words text={r.answer} /></div>}</li>)}</ol></section>;
  return (
    <article className="sheet">
      <header><h2>{s.title}</h2><a className="no-print" href={`#/lesson/${s.lesson}`}>Open the lesson</a></header>
      {!shown ? <>{questions || <p>Say the main idea and three points out loud.</p>}<button type="button" className="primary" onClick={() => setShown(true)}>Show the sheet</button></> : <>
        <div className="idea"><Words text={s.idea} /></div>
        <div className="sheet-columns">
          {s.points.length > 0 && <section><h3>Know this</h3><ul>{s.points.map((p) => <li key={p}><Words text={p} /></li>)}</ul></section>}
          {s.terms.length > 0 && <section><h3>Words</h3><dl>{s.terms.map((t) => <div key={t.term}><dt><Inline text={t.term} /></dt><dd><Words text={t.meaning} /></dd></div>)}</dl></section>}
          {s.traps.length > 0 && <section><h3>Easy to get wrong</h3><ul>{s.traps.map((t) => <li key={t}><Words text={t} /></li>)}</ul></section>}
          {s.example && <section><h3>Example</h3><Markdown text={s.example} /></section>}
          {questions}
        </div>
      </>}
    </article>
  );
}

