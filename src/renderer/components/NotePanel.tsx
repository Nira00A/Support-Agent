import { lazy, Suspense, useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import type { ItemKey, Note } from '../../shared/types.ts';
import { call, go, noteRoute, openLink, toast, useAutosave, useCall } from '../lib.ts';
import type { NoteEditorHandle } from './NoteEditor.tsx';

const Editor = lazy(async () => ({ default: (await import('./NoteEditor.tsx')).NoteEditor }));

/** Opens what `[[name]]` leads to, and makes the note first if there is none. */
export async function openNote(name: string) {
  try {
    const id = await call('notes.resolve', name) ?? (await call('notes.create', { title: name, item: '', body: '' })).id;
    go(noteRoute(id));
  } catch (e) { toast((e as Error).message, 'error'); }
}

/** The one note that belongs to a lesson, question or anything else. Its file is made on the first keystroke. */
export function NotePanel({ item, title, tools, onLink, ref }: { item: ItemKey; title: string; tools?: ReactNode; onLink?: (url: string) => boolean; ref?: Ref<NoteEditorHandle> }) {
  const { data, isFetched } = useCall('notes.forItem', item);
  return (
    <aside className="note-panel" aria-label="Your note">
      {isFetched ? <NoteBody key={item} note={data ?? null} item={item} title={title} tools={tools} onLink={onLink} ref={ref} /> : <header><b>Note</b></header>}
    </aside>
  );
}

export function NoteBody({ note, item, title, tools, onLink, ref }: { note: Note | null; item: ItemKey; title: string; tools?: ReactNode; onLink?: ((url: string) => boolean) | undefined; ref?: Ref<NoteEditorHandle> | undefined }) {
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

  // A change made in Obsidian shows here, unless something is still being typed.
  useEffect(() => {
    if (!note || (file.current && note.version === file.current.version)) return;
    if (settle(note.body)) { file.current = { id: note.id, version: note.version }; setText(note.body); setStarted(true); }
  }, [note, settle]);

  return (
    <>
      <header><b>Note</b>{tools}<span className="muted" role="status">{started && text ? status : ''}</span>{file.current && item && <a className="quiet-link" href={`#/${noteRoute(file.current.id)}`}>Open in Notes</a>}</header>
      <Suspense fallback={<div className="note-editor" />}>
        <Editor ref={ref} value={text} label="Note" hint="Write anything. [[Name]] links to another note, and #tag groups them." titles={() => lists.current.titles} tags={() => lists.current.tags} onChange={(t) => { setText(t); setStarted(true); }} onNote={(name) => void openNote(name)} onLink={(url) => { if (!onLink?.(url)) { if (url.startsWith('#/')) go(url.slice(2)); else openLink(url); } }} />
      </Suspense>
      {note && note.backlinks.length > 0 && <footer>Linked from {note.backlinks.map((b, i) => <span key={b.id}>{i > 0 && ', '}<a href={`#/${noteRoute(b.id)}`}>{b.title}</a></span>)}</footer>}
    </>
  );
}
