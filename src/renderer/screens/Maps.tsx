import '@xyflow/react/dist/style.css';
import {
  addEdge, Background, BackgroundVariant, BaseEdge, Controls, getBezierPath, Handle, MiniMap, Position, ReactFlow, ReactFlowProvider, useEdgesState, useInternalNode, useNodesState, useReactFlow, type Edge, type EdgeProps, type InternalNode, type Node, type NodeProps,
} from '@xyflow/react';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { CustomMap, CustomNode, LessonProgress, MapNodeKind, SearchHit } from '../../shared/types.ts';
import { Icon } from '../components/marks.tsx';
import { Confirm, Dialog, Empty, PageHead } from '../components/ui.tsx';
import { call, content, go, goBack, plural, toast, useAction, useAutosave, useCall } from '../lib.ts';

const COLORS = ['blue', 'green', 'gold', 'red', 'grey'] as const;
type MapNode = Node<Omit<CustomNode, 'id' | 'x' | 'y'>, 'item'>;
type Draft = Omit<CustomNode, 'id' | 'x' | 'y'>;
const draft = (kind: MapNodeKind, label: string, ref = ''): Draft => ({ kind, label, ref, color: kind === 'text' ? 'grey' : 'blue', done: false });

export function Maps() {
  const { data, error } = useCall('maps.list');
  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState<{ id: string; title: string } | null>(null);
  const remove = useAction('maps.remove');
  if (error) throw error;
  if (!data) return null;
  return (
    <div className="page">
      <PageHead title="My maps" detail="Draw your own roadmaps from lessons, topics, links and notes."><button type="button" className="primary" onClick={() => setCreating(true)}>New map</button></PageHead>
      {data.length === 0 ? <Empty>No maps yet. Start one empty, or from your current path.</Empty> : (
        <ul className="rows">{data.map((m) => <li key={m.id}><a href={`#/map/${m.id}`}><span>{m.title}</span><span className="muted">{m.done} of {plural(m.nodes, 'item')} done</span></a><button type="button" className="quiet" onClick={() => setRemoving(m)}>Delete</button></li>)}</ul>
      )}
      {creating && <NewMap onClose={() => setCreating(false)} />}
      {removing && <Confirm title={`Delete ${removing.title}?`} text="The map is removed from your data folder. Your progress is not affected." action="Delete map" onConfirm={() => remove.mutate(removing.id)} onClose={() => setRemoving(null)} />}
    </div>
  );
}

function NewMap({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [fromPath, setFromPath] = useState(false);
  const create = useAction('maps.create', (id) => go(`map/${id}`));
  return (
    <Dialog title="New map" onClose={onClose}>
      <form className="fields" onSubmit={(e) => { e.preventDefault(); create.mutate({ title, fromPath }); }}>
        <label>Name<input autoFocus required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Weeks before the interview" /></label>
        <label className="check"><input type="checkbox" checked={fromPath} onChange={(e) => setFromPath(e.target.checked)} />Start with the lessons on my path</label>
        <div className="actions"><button type="submit" className="primary" disabled={!title.trim()}>Create map</button><button type="button" onClick={onClose}>Cancel</button></div>
      </form>
    </Dialog>
  );
}

export function MapEditor({ id }: { id: string }) {
  const [map, setMap] = useState<CustomMap | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { call('maps.get', id).then(setMap, () => setError('This map cannot be opened. Its file may have been moved or damaged.')); }, [id]);
  if (error) return <div className="page"><h1>Map unavailable</h1><p>{error} <a href="#/maps">Back to My maps</a></p></div>;
  return map && <ReactFlowProvider><Canvas map={map} /></ReactFlowProvider>;
}

const Progress = createContext<Record<string, LessonProgress>>({});
const nodeTypes = { item: ItemNode };
const edgeTypes = { default: NearestEdge };

/** Joins two items at the sides that face each other, wherever they are dragged. */
function NearestEdge({ id, source, target, selected = false }: EdgeProps) {
  const from = useInternalNode(source);
  const to = useInternalNode(target);
  if (!from?.measured.width || !to?.measured.width) return null;
  const box = (n: InternalNode) => ({ x: n.internals.positionAbsolute.x, y: n.internals.positionAbsolute.y, w: n.measured.width!, h: n.measured.height! });
  const [a, b] = [box(from), box(to)];
  const dx = b.x + b.w / 2 - (a.x + a.w / 2);
  const dy = b.y + b.h / 2 - (a.y + a.h / 2);
  const sideways = Math.abs(dx) / (a.w + b.w) > Math.abs(dy) / (a.h + b.h);
  const end = (n: typeof a, forward: boolean) => (sideways
    ? { x: forward ? n.x + n.w : n.x, y: n.y + n.h / 2, position: forward ? Position.Right : Position.Left }
    : { x: n.x + n.w / 2, y: forward ? n.y + n.h : n.y, position: forward ? Position.Bottom : Position.Top });
  const start = end(a, sideways ? dx > 0 : dy > 0);
  const finish = end(b, sideways ? dx < 0 : dy < 0);
  const [path] = getBezierPath({ sourceX: start.x, sourceY: start.y, sourcePosition: start.position, targetX: finish.x, targetY: finish.y, targetPosition: finish.position });
  return <BaseEdge id={id} path={path} style={selected ? { stroke: 'var(--blue)' } : undefined} />;
}

function ItemNode({ id, data, selected }: NodeProps<MapNode>) {
  const flow = useReactFlow<MapNode>();
  const progress = useContext(Progress)[data.ref];
  const done = data.kind === 'lesson' ? Boolean(progress?.completed || progress?.known) : data.done;
  const stars = progress && data.kind === 'lesson' ? [progress.read, progress.bestQuiz && progress.bestQuiz.score / progress.bestQuiz.total >= 0.8, progress.answered.length >= 3].filter(Boolean).length : 0;
  return (
    <div className={`map-node ${data.color} ${done ? 'done' : ''} ${selected ? 'selected' : ''}`}>
      <Handle type="target" position={Position.Top} /><Handle type="source" position={Position.Bottom} />
      <input type="checkbox" className="nodrag" checked={done} disabled={data.kind === 'lesson'} aria-label={`${data.label} done`} title={data.kind === 'lesson' ? 'Ticks itself when the level is complete' : undefined} onChange={(e) => flow.updateNodeData(id, { done: e.target.checked })} />
      <span>{data.label}{data.kind === 'lesson' && !done && stars > 0 && <small>{plural(stars, 'star')}</small>}</span>
    </div>
  );
}

function Canvas({ map }: { map: CustomMap }) {
  const flow = useReactFlow<MapNode>();
  const holder = useRef<HTMLDivElement>(null);
  const { data: progress } = useCall('progress.all');
  const [title, setTitle] = useState(map.title);
  const [nodes, setNodes, onNodesChange] = useNodesState<MapNode>(map.nodes.map(({ id, x, y, ...data }) => ({ id, type: 'item', position: { x, y }, data })));
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(map.edges);

  const current: CustomMap = {
    id: map.id, title: title.trim() || 'Untitled map', updatedAt: '',
    nodes: nodes.map((n) => ({ id: n.id, ...n.data, x: n.position.x, y: n.position.y })),
    edges: edges.map(({ id, source, target }) => ({ id, source, target })),
  };
  const { status } = useAutosave(JSON.stringify(current), 'Your map', (text) => call('maps.save', JSON.parse(text) as CustomMap));

  const add = (data: Draft, at?: { x: number; y: number }) => {
    const box = holder.current!.getBoundingClientRect();
    const shift = (nodes.length % 6) * 28;
    const position = flow.screenToFlowPosition(at ?? { x: box.left + box.width / 2 - 100 + shift, y: box.top + box.height / 3 + shift });
    setNodes((all) => [...all.map((n) => ({ ...n, selected: false })), { id: crypto.randomUUID(), type: 'item', position, data, selected: true }]);
  };
  const drop = (e: React.DragEvent) => {
    const raw = e.dataTransfer.getData('application/cobalt');
    if (!raw) return;
    e.preventDefault();
    add(JSON.parse(raw) as Draft, { x: e.clientX, y: e.clientY });
  };
  const selected = nodes.filter((n) => n.selected);
  const one = selected.length === 1 ? selected[0]! : null;

  return (
    <Progress.Provider value={progress ?? {}}>
      <div className="map-editor">
        <header><button type="button" className="back" aria-label="Back" title="Back (Alt+Left)" onClick={() => goBack('maps')}><Icon name="left" /></button><input aria-label="Map name" value={title} onChange={(e) => setTitle(e.target.value)} /><span className="muted" role="status">{status}</span></header>
        <Palette onAdd={add} />
        <div ref={holder} className="map-canvas" onDrop={drop} onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }}>
          <ReactFlow<MapNode> nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={(c) => setEdges((all) => addEdge({ ...c, id: crypto.randomUUID() }, all))}
            fitView={map.nodes.length > 0} fitViewOptions={{ maxZoom: 1, padding: '40px' }} minZoom={0.1} deleteKeyCode={['Delete', 'Backspace']} proOptions={{ hideAttribution: false }}>
            <Background variant={BackgroundVariant.Dots} gap={24} /><Controls showInteractive={false} /><MiniMap pannable zoomable />
          </ReactFlow>
          {nodes.length === 0 && <p className="canvas-hint">Drag something from the left onto this canvas, then connect items by pulling from the dot under one to the dot above another.</p>}
          {selected.length > 0 && (
            <div className="node-tools" role="toolbar" aria-label="Selected item">
              {one && one.data.kind !== 'lesson' && <input aria-label="Text" value={one.data.label} onChange={(e) => flow.updateNodeData(one.id, { label: e.target.value })} />}
              {COLORS.map((c) => <button key={c} type="button" className={`swatch ${c}`} aria-label={`Colour ${c}`} aria-pressed={selected.every((n) => n.data.color === c)} onClick={() => selected.forEach((n) => flow.updateNodeData(n.id, { color: c }))} />)}
              {one?.data.kind === 'lesson' && content().lessons.has(one.data.ref) && <button type="button" onClick={() => go(`lesson/${one.data.ref}`)}>Open lesson</button>}
              {one?.data.kind === 'link' && <button type="button" onClick={() => call('app.openLink', one.data.ref).catch((e: Error) => toast(e.message, 'error'))}>Open link</button>}
              <button type="button" onClick={() => void flow.deleteElements({ nodes: selected })}>Delete</button>
            </div>
          )}
        </div>
      </div>
    </Progress.Provider>
  );
}

function Palette({ onAdd }: { onAdd: (data: Draft) => void }) {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [link, setLink] = useState('');
  useEffect(() => {
    let current = true;
    void call('content.search', query.trim()).then((h) => { if (current) setHits(h.filter((x) => x.kind === 'lesson').slice(0, 12)); }).catch(() => {});
    return () => { current = false; };
  }, [query]);
  const topics = content().index.topics.filter((t) => t.title.toLowerCase().includes(query.trim().toLowerCase()));
  const lessons = query.trim() ? hits.map((h) => ({ id: h.id, title: h.title })) : content().index.lessons.filter((l) => l.phase === 11).slice(0, 8);
  const addLink = () => {
    let url: URL;
    try { url = new URL(link.trim()); } catch { return toast('Enter a full web address, starting with https://', 'error'); }
    if (!/^https?:$/.test(url.protocol)) return toast('Enter a full web address, starting with https://', 'error');
    onAdd(draft('link', url.hostname.replace(/^www\./, '') + (url.pathname === '/' ? '' : url.pathname), url.href));
    setLink('');
  };
  const item = (data: Draft, key: string) => (
    <li key={key}><button type="button" draggable onDragStart={(e) => { e.dataTransfer.setData('application/cobalt', JSON.stringify(data)); e.dataTransfer.effectAllowed = 'copy'; }} onClick={() => onAdd(data)}>{data.label}</button></li>
  );
  return (
    <aside className="palette" aria-label="Things to add">
      <ul>{item(draft('text', 'New note'), 'note')}</ul>
      <form onSubmit={(e) => { e.preventDefault(); addLink(); }}><label>Link<span className="join"><input value={link} placeholder="https://" onChange={(e) => setLink(e.target.value)} /><button type="submit">Add</button></span></label></form>
      <label>Lessons and topics<input value={query} placeholder="Filter" onChange={(e) => setQuery(e.target.value)} /></label>
      <h3>Lessons</h3>
      {lessons.length ? <ul>{lessons.map((l) => item(draft('lesson', l.title, l.id), l.id))}</ul> : <Empty>No lesson matches.</Empty>}
      <h3>Topics</h3>
      {topics.length ? <ul>{topics.map((t) => item(draft('topic', t.title, t.id), t.id))}</ul> : <Empty>No topic matches.</Empty>}
    </aside>
  );
}
