import { Suspense, useDeferredValue, useEffect, useState } from 'react';
import { formatDay, localDay } from '../../shared/dates.ts';
import { NoteBody, openNote } from '../components/NotePanel.tsx';
import { Icon } from '../components/marks.tsx';
import { Confirm, Empty, PageHead, Tabs } from '../components/ui.tsx';
import { call, go, noteRoute, plural, refresh, routeOf, saveAll, swap, toast, useAction, useCall, useKept } from '../lib.ts';
import { soon } from '../soon.tsx';

const NoteGraph = soon(async () => (await import('../components/NoteGraph.tsx')).NoteGraph);

export function Notes({ id }: { id: string }) {
  const [query, setQuery] = useKept('notes-search', '');
  const [view, setView] = useKept<'write' | 'graph'>('notes-view', 'write');
  const wanted = useDeferredValue(query.trim());
  const { data: all } = useCall('notes.list');
  const { data: found } = useCall('notes.search', wanted);
  const list = wanted ? found : all;
  const tags = [...new Set((all ?? []).flatMap((n) => n.tags))].sort().slice(0, 40);
  const create = useAction('notes.create', (note) => { setView('write'); go(noteRoute(note.id)); });
  const folder = useAction('notes.openFolder');
  if (!all) return null;
  const add = () => create.mutate({ title: query.trim() && !query.startsWith('#') ? query.trim() : `Note ${formatDay(localDay(), { day: 'numeric', month: 'short' })}`, item: '', body: '' });
  const open = id && view === 'write' ? id : '';

  return (
    <div className="page">
      <PageHead title="Notes" detail={all.length ? `${plural(all.length, 'note')}, kept as Markdown files that Obsidian can open` : 'Kept as Markdown files that Obsidian can open'}>
        <button type="button" onClick={() => folder.mutate(undefined)}>Open folder</button><button type="button" className="primary" onClick={add}>New note</button>
      </PageHead>
      <Tabs label="Notes view" value={view} tabs={[{ id: 'write', label: 'Notes', icon: 'note' }, { id: 'graph', label: 'Graph', icon: 'network' }]} onChange={setView} />
      <div className="notes-page">
        <nav aria-label="All notes">
          <input type="search" aria-label="Search notes" value={query} placeholder="Search text or #tag" onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && list?.[0]) { setView('write'); go(noteRoute(list[0].id)); } }} />
          {tags.length > 0 && <div className="chips">{tags.map((t) => <button key={t} type="button" className="chip" aria-pressed={query === `#${t}`} onClick={() => setQuery(query === `#${t}` ? '' : `#${t}`)}>#{t}</button>)}</div>}
          <ul className="note-list">{(list ?? []).slice(0, 200).map((n) => <li key={n.id}><a href={`#/${noteRoute(n.id)}`} aria-current={n.id === open ? 'true' : undefined} onClick={() => setView('write')}><b>{n.title}</b><small>{n.snippet || 'Empty'}</small></a></li>)}</ul>
          {list?.length === 0 && <Empty>{wanted ? 'No note matches.' : 'Notes you write beside lessons, questions and videos appear here.'}</Empty>}
        </nav>
        {view === 'graph' ? <GraphView /> : open ? <OpenNote key={open} id={open} /> : <div className="note-blank"><Icon name="note" size={28} /><p>Choose a note, or start a new one.</p></div>}
      </div>
    </div>
  );
}

function GraphView() {
  const { data } = useCall('notes.graph');
  if (!data) return null;
  if (data.nodes.length === 0) return <div className="note-blank"><Icon name="network" size={28} /><p>Link notes with [[their name]] and they join up here.</p></div>;
  return <Suspense fallback={<div className="note-graph" />}><NoteGraph graph={data} onOpen={(id, missing) => { if (missing) void openNote(id); else go(noteRoute(id)); }} /></Suspense>;
}

function OpenNote({ id }: { id: string }) {
  const { data: note, error } = useCall('notes.get', id);
  const [title, setTitle] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  useEffect(() => { setTitle(null); }, [note?.title]);
  if (error) return <div className="note-blank"><p>{error.message}</p></div>;
  if (!note) return <div className="note-full" />;
  const log = id.startsWith('log:');
  const rename = async () => {
    const next = title?.trim();
    if (!next || next === note.title) return setTitle(null);
    try { await saveAll(); const to = await call('notes.rename', { id, title: next }); swap(noteRoute(to)); await refresh(); } catch (e) { toast((e as Error).message, 'error'); setTitle(null); }
  };
  const remove = async () => {
    try { await saveAll(); await call('notes.remove', id); swap('notes'); toast('Moved to the Recycle Bin'); await refresh(); } catch (e) { toast((e as Error).message, 'error'); }
  };
  return (
    <article className="note-full">
      <div className="note-title">
        <input aria-label="Note name" value={title ?? note.title} disabled={log} onChange={(e) => setTitle(e.target.value)} onBlur={() => void rename()} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setTitle(null); } }} />
        {note.item && <a className="button" href={`#/${routeOf(note.item)}`}>Open its page</a>}
        <button type="button" className="icon-button" aria-label="Delete note" onClick={() => setRemoving(true)}><Icon name="trash" /></button>
      </div>
      <NoteBody note={note} item="" title={note.title} />
      {removing && <Confirm title={`Delete ${note.title}?`} text="The file goes to the Recycle Bin, so you can bring it back from there." action="Delete note" onConfirm={() => void remove()} onClose={() => setRemoving(false)} />}
    </article>
  );
}
