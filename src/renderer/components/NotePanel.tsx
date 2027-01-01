import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { ItemKey, Note } from '../../shared/types.ts';
import { call, go, noteRoute, openLink, saveAll, toast, useAutosave, useCall, useKey } from '../lib.ts';
import { closePane, FULL, openBeside, readPath, usePane, useSplit } from '../panes.ts';
import { padPath, readPad } from '../sections.ts';
import { Edge } from './Edge.tsx';
import { Icon } from './marks.tsx';
import type { NoteEditorHandle } from './NoteEditor.tsx';
import { soon } from '../soon.tsx';

const Editor = soon(async () => (await import('./NoteEditor.tsx')).NoteEditor);

/** Opens what `[[name]]` leads to, and makes the note first if there is none. */
export async function openNote(name: string) {
  try {
    const id = await call('notes.resolve', name) ?? (await call('notes.create', { title: name, item: '', body: '' })).id;
    go(noteRoute(id));
  } catch (e) { toast((e as Error).message, 'error'); }
}

/** The editor of each note on screen, and what its page does with a link in it. The note may be on another screen than its page. */
const editors = new Map<ItemKey, NoteEditorHandle>();
const followers = new Map<ItemKey, (url: string) => boolean>();
export const writeInNote = (item: ItemKey, text: string) => editors.get(item)?.insert(text);

/** Whether the note of this page is on a screen of its own, and which. */
export function usePadOf(item: ItemKey) {
  const { panes, active } = useSplit();
  const pad = panes.find((p) => { const { screen, id } = readPath(p.path); return screen === 'pad' && readPad(id).item === item; });
  return pad && { id: pad.id, active: pad.id === active };
}

const HEIGHT = { least: 15, most: 75, first: 34 };
const savedHeight = () => { const kept = Number(localStorage.getItem('note-height')); return kept >= HEIGHT.least && kept <= HEIGHT.most ? kept : HEIGHT.first; };

/** The one note that belongs to a lesson, question or anything else, below the page like the terminal of an editor. Its file is made on the first keystroke. */
export function NotePanel({ item, title, tools, onLink }: { item: ItemKey; title: string; tools?: ReactNode; onLink?: (url: string) => boolean }) {
  const { foot } = usePane();
  const { data, isFetched } = useCall('notes.forItem', item);
  const [open, setOpen] = useState(() => localStorage.getItem('note-open') !== 'no');
  const [height, setHeight] = useState(savedHeight);
  const panel = useRef<HTMLElement>(null);
  const pad = usePadOf(item);
  const show = (on: boolean) => { setOpen(on); localStorage.setItem('note-open', on ? 'yes' : 'no'); };
  const resize = (to: number) => { setHeight(to); localStorage.setItem('note-height', String(to)); };
  useEffect(() => { if (!onLink) return; followers.set(item, onLink); return () => { if (followers.get(item) === onLink) followers.delete(item); }; }, [item, onLink]);
  // As in an editor: shows it, moves the cursor there, and puts it away again.
  useKey((e) => e.ctrlKey && e.code === 'Backquote' && !pad, () => {
    if (open && panel.current?.contains(document.activeElement)) return show(false);
    show(true);
    requestAnimationFrame(() => editors.get(item)?.focus());
  });
  if (!foot) return null;
  // What was just written has to be in the file before another screen reads it.
  const beside = async () => { if (await saveAll() && !openBeside(padPath(item, title))) toast(FULL); };
  const actions = <>{tools}<button type="button" className="icon-button" aria-label="Open the note in a split screen" title="Open in a split screen. You can also drag this bar." onClick={() => void beside()}><Icon name="split" /></button></>;
  const fold = <button type="button" className="icon-button" aria-label={open ? 'Fold the note' : 'Unfold the note'} aria-expanded={open} title="Ctrl+`" onClick={() => show(!open)}><Icon name={open ? 'down' : 'up'} /></button>;
  return createPortal(
    <aside ref={panel} className={`terminal docked ${open && !pad ? '' : 'folded'}`} aria-label="Your note" style={{ '--note': `${height}%` } as React.CSSProperties}>
      {pad ? <header><span className="prompt"><Icon name="prompt" /><b>Note</b></span><span className="muted">On its own screen</span>{tools}<button type="button" className="quiet" onClick={() => closePane(pad.id)}>Bring it back here</button></header> : (
        <>
          {open && <Edge label="Height of the note" className="note-edge" more="ArrowUp" value={height} least={HEIGHT.least} most={HEIGHT.most} first={HEIGHT.first} unit="% of the screen"
            at={(el, e) => { const pane = el.closest('.pane')!.getBoundingClientRect(); return ((pane.bottom - e.clientY) / pane.height) * 100; }}
            show={(el, v) => el.parentElement!.style.setProperty('--note', `${v}%`)} onChange={resize} />}
          {isFetched ? <NoteBody key={item} note={data ?? null} item={item} title={title} tools={actions} end={fold} page={padPath(item, title)} onBar={() => show(!open)} /> : <header><span className="prompt"><Icon name="prompt" /><b>Note</b></span></header>}
        </>
      )}
    </aside>, foot);
}

export function NoteBody({ note, item, title, tools, end, page, onBar }: { note: Note | null; item: ItemKey; title: string; tools?: ReactNode; end?: ReactNode; /** Set where the bar can be dragged to a screen of its own. */ page?: string; onBar?: () => void }) {
  const file = useRef(note ? { id: note.id, version: note.version } : null);
  const [text, setText] = useState(note?.body ?? '');
  const [started, setStarted] = useState(Boolean(note));
  const lists = useRef<{ titles: string[]; tags: string[] }>({ titles: [], tags: [] });
  const { data: all } = useCall('notes.list');
  lists.current = { titles: (all ?? []).map((n) => n.title), tags: [...new Set((all ?? []).flatMap((n) => n.tags))] };

  const { status, settle } = useAutosave(text, 'Your note', async (body) => {
    if (!file.current) {
      if (!body.trim()) return;
      const made = await call('notes.create', { title, item, body });
      file.current = { id: made.id, version: made.version };
      return;
    }
    const saved = await call('notes.save', { ...file.current, body });
    file.current = { id: saved.id, version: saved.version };
    if (saved.conflict) toast(`Another program had changed this note. That version was kept as "${saved.conflict}".`);
  });

  // A change made in Obsidian or on another screen shows here, unless something is still being typed.
  useEffect(() => {
    if (!note || (file.current && note.version === file.current.version)) return;
    if (settle(note.body)) { file.current = { id: note.id, version: note.version }; setText(note.body); setStarted(true); }
  }, [note, settle]);

  const editor = (handle: NoteEditorHandle | null) => {
    if (!item || !handle) return;
    editors.set(item, handle);
    return () => { if (editors.get(item) === handle) editors.delete(item); };
  };
  const follow = (url: string) => {
    if (followers.get(item)?.(url)) return;
    if (url.startsWith('#/')) go(url.slice(2)); else openLink(url);
  };

  return (
    <>
      <header onDoubleClick={onBar && ((e) => { if (!(e.target as Element).closest('button, a')) onBar(); })} draggable={Boolean(page)} data-page={page}>
        <span className="prompt"><Icon name="prompt" /><b>Note</b></span>
        <span className="muted" role="status">{started && text ? status : ''}</span>
        {file.current && item && <a className="quiet-link" href={`#/${noteRoute(file.current.id)}`}>Open in Notes</a>}{tools}{end}
      </header>
      <Suspense fallback={<div className="note-editor" />}>
        <Editor ref={editor} name={item || note?.item || note?.id || title} value={text} label="Note" hint="Write anything. [[Name]] links to another note, and #tag groups them." titles={() => lists.current.titles} tags={() => lists.current.tags} onChange={(t) => { setText(t); setStarted(true); }} onNote={(name) => void openNote(name)} onLink={follow} />
      </Suspense>
      {note && note.backlinks.length > 0 && <footer>Linked from {note.backlinks.map((b, i) => <span key={b.id}>{i > 0 && ', '}<a href={`#/${noteRoute(b.id)}`}>{b.title}</a></span>)}</footer>}
    </>
  );
}
