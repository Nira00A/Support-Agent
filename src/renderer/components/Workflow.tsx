import '@xyflow/react/dist/style.css';
import {
  addEdge, Background, BackgroundVariant, ConnectionMode, Controls, Handle, MarkerType, MiniMap, NodeResizer, Position, ReactFlow, ReactFlowProvider, useEdgesState, useNodesState, useReactFlow, type Edge, type Node, type NodeProps, type OnConnectEnd,
} from '@xyflow/react';
import { createContext, useContext, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { CARD_COLORS, type Workflow as Flow, type WorkflowCard } from '../../shared/types.ts';
import { call, useAutosave, useKey } from '../lib.ts';
import { Icon } from './marks.tsx';
import { NearestEdge } from './NearestEdge.tsx';

export interface WorkflowHandle { add(text: string): void }
type Card = Node<Pick<WorkflowCard, 'text' | 'color'>, 'card'>;
const SIZE = { width: 220, height: 84 };
const SIDES = [Position.Top, Position.Right, Position.Bottom, Position.Left] as const;
const DRAG = 'application/cobalt-card';
/** A line pulled shorter than this was a click, not a wish for a new card. */
const PULL = 40;

/** The owner's own drawing under a hackathon: cards joined by lines. */
export function Workflow({ hackathon, ref }: { hackathon: string; ref?: Ref<WorkflowHandle> }) {
  return <FlowBoard key={hackathon} title="Workflow" empty="Nothing here yet. Add a card for each part of your project, then join them in the order they happen." load={() => call('hackathons.workflow', hackathon)} save={(flow) => call('hackathons.saveWorkflow', { id: hackathon, ...flow })} handle={ref} />;
}

interface Board { title: string; empty: string; save: (flow: Flow) => Promise<unknown>; handle?: Ref<WorkflowHandle> | undefined }

/** Cards and lines on a canvas. Give it a new key for another drawing. */
export function FlowBoard({ load, ...board }: Board & { load: () => Promise<Flow> }) {
  const [flow, setFlow] = useState<Flow | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    load().then((f) => { if (current) setFlow(f); }, (e: Error) => setError(e.message));
    return () => { current = false; };
    // It is read once. What follows is drawn here and only saved.
  }, []);
  if (error) return <p className="notice error">The drawing could not be opened. {error}</p>;
  if (!flow) return <section className="workflow" aria-busy="true" />;
  return <ReactFlowProvider><Canvas start={flow} {...board} /></ReactFlowProvider>;
}

const Editing = createContext<{ id: string | null; set: (id: string | null) => void }>({ id: null, set: () => {} });
const nodeTypes = { card: CardNode };
const edgeTypes = { default: NearestEdge };

function CardNode({ id, data, selected }: NodeProps<Card>) {
  const flow = useReactFlow<Card>();
  const editing = useContext(Editing);
  const finish = (field: HTMLTextAreaElement) => {
    // A card grows to show everything that was written on it.
    const more = field.scrollHeight - field.clientHeight;
    if (more > 0) flow.updateNode(id, (n) => ({ height: Math.min(600, (n.height ?? SIZE.height) + more) }));
    editing.set(null);
  };
  return (
    <div className={`flow-card ${data.color} ${selected ? 'selected' : ''}`} onDoubleClick={() => editing.set(id)}>
      <NodeResizer isVisible={Boolean(selected)} minWidth={110} minHeight={48} color="var(--cyan)" />
      {SIDES.map((side) => <Handle key={side} id={side} type="source" position={side} />)}
      {editing.id === id
        ? <textarea className="nodrag nowheel" aria-label="Card text" autoFocus value={data.text} onFocus={(e) => e.currentTarget.setSelectionRange(data.text.length, data.text.length)} onChange={(e) => flow.updateNodeData(id, { text: e.target.value })} onBlur={(e) => finish(e.currentTarget)} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.blur(); } }} />
        : <div className={selected ? 'nowheel' : undefined}>{data.text || <span className="muted">Double-click to write</span>}</div>}
    </div>
  );
}

function Canvas({ start, title, empty, save, handle }: Board & { start: Flow }) {
  const flow = useReactFlow<Card>();
  const section = useRef<HTMLElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<Card>(start.cards.map(({ id, x, y, w, h, text, color }) => ({ id, type: 'card', position: { x, y }, width: w, height: h, data: { text, color } })));
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(start.lines);
  const [removed, setRemoved] = useState<{ nodes: Card[]; edges: Edge[] } | null>(null);

  const current: Flow = {
    cards: nodes.map((n) => ({ id: n.id, ...n.data, x: Math.round(n.position.x), y: Math.round(n.position.y), w: Math.round(n.width ?? SIZE.width), h: Math.round(n.height ?? SIZE.height) })),
    lines: edges.map(({ id, source, target, label }) => ({ id, source, target, label: typeof label === 'string' ? label : '' })),
  };
  const { status } = useAutosave(JSON.stringify(current), 'Your drawing', (text) => save(JSON.parse(text) as Flow));

  /** Adds a card at a place on the canvas, or in the middle of what is visible. */
  const add = (at?: { x: number; y: number }, text = '', from?: string) => {
    const id = crypto.randomUUID();
    const box = holder.current!.getBoundingClientRect();
    const shift = at ? 0 : (nodes.length % 6) * 26;
    const position = at ?? flow.screenToFlowPosition({ x: box.left + box.width / 2 - SIZE.width / 2 + shift, y: box.top + box.height / 3 + shift });
    const height = text ? Math.min(260, 40 + Math.ceil(text.length / 30) * 22) : SIZE.height;
    const color = nodes.find((n) => n.id === from)?.data.color ?? 'blue';
    setNodes((all) => [...all.map((n) => ({ ...n, selected: false })), { id, type: 'card', position, width: text ? 260 : SIZE.width, height, data: { text, color }, selected: true }]);
    if (from) setEdges((all) => [...all, { id: crypto.randomUUID(), source: from, target: id }]);
    if (!text) setEditing(id);
  };
  useImperativeHandle(handle, () => ({ add: (text) => { add(undefined, text); section.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }); } }));

  const pulled: OnConnectEnd = (_, state) => {
    if (state.toNode || !state.fromNode || !state.from || !state.to || Math.hypot(state.to.x - state.from.x, state.to.y - state.from.y) < PULL) return;
    const side = state.fromPosition;
    add({ x: state.to.x - (side === Position.Left ? SIZE.width : side === Position.Right ? 0 : SIZE.width / 2), y: state.to.y - (side === Position.Top ? SIZE.height : side === Position.Bottom ? 0 : SIZE.height / 2) }, '', state.fromNode.id);
  };
  const middle = (e: { clientX: number; clientY: number }) => { const p = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }); return { x: p.x - SIZE.width / 2, y: p.y - SIZE.height / 2 }; };
  const undo = () => {
    if (!removed) return;
    setNodes((all) => [...all, ...removed.nodes.filter((n) => !all.some((x) => x.id === n.id))]);
    setEdges((all) => [...all, ...removed.edges.filter((n) => !all.some((x) => x.id === n.id))]);
    setRemoved(null);
  };
  /** Two frames later the canvas knows its new size. */
  const show = (all: boolean) => { setFull(all); requestAnimationFrame(() => requestAnimationFrame(() => void flow.fitView({ maxZoom: 1, padding: '60px' }))); };
  const typing = () => document.activeElement?.matches('input, textarea, [contenteditable="true"]') ?? false;
  useKey((e) => (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && Boolean(removed) && !typing(), undo);
  useKey((e) => full && e.key === 'Escape' && !typing(), () => show(false));

  const cards = nodes.filter((n) => n.selected);
  const lines = edges.filter((e) => e.selected);
  const line = lines.length === 1 && cards.length === 0 ? lines[0]! : null;

  return (
    <Editing.Provider value={{ id: editing, set: setEditing }}>
      <section ref={section} className={full ? 'workflow full' : 'workflow'} aria-label={title}>
        <header className="section-head">
          <h2>{title}</h2>
          <button type="button" draggable onDragStart={(e) => { e.dataTransfer.setData(DRAG, 'card'); e.dataTransfer.effectAllowed = 'copy'; }} onClick={() => add()}><Icon name="plus" />Add a card</button>
          <span className="hint">Drag this in, or double-click the canvas. Pull a line from a card's edge to another card, or into empty space for a new one.</span>
          {removed && <button type="button" className="push" onClick={undo}>Undo delete</button>}
          <span className={removed ? 'muted' : 'muted push'} role="status">{status}</span>
          <button type="button" onClick={() => show(!full)}>{full ? 'Close full view' : 'Full view'}</button>
        </header>
        <div ref={holder} className="map-canvas" onDrop={(e) => { if (!e.dataTransfer.types.includes(DRAG)) return; e.preventDefault(); add(middle(e)); }} onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } }}
          onDoubleClick={(e) => { if ((e.target as Element).classList.contains('react-flow__pane')) add(middle(e)); }}>
          <ReactFlow<Card> nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={(c) => { if (c.source !== c.target) setEdges((all) => addEdge({ ...c, id: crypto.randomUUID() }, all)); }} onConnectEnd={pulled} onDelete={setRemoved}
            connectionMode={ConnectionMode.Loose} connectionRadius={30} defaultEdgeOptions={{ markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 } }} defaultMarkerColor={null} zoomOnDoubleClick={false}
            // Inside the page the wheel scrolls the page. With Ctrl, or in the full view, it zooms.
            zoomOnScroll={full} preventScrolling={full} zoomActivationKeyCode="Control"
            fitView={start.cards.length > 0} fitViewOptions={{ maxZoom: 1, padding: '60px' }} minZoom={0.15} deleteKeyCode={['Delete', 'Backspace']}>
            <Background variant={BackgroundVariant.Dots} gap={24} /><Controls showInteractive={false} />{full && <MiniMap pannable zoomable />}
          </ReactFlow>
          {nodes.length === 0 && <p className="canvas-hint">{empty}</p>}
          {(cards.length > 0 || line) && editing === null && (
            <div className="node-tools" role="toolbar" aria-label={line ? 'Selected line' : 'Selected card'}>
              {line && <input aria-label="Line label" placeholder="Label" value={typeof line.label === 'string' ? line.label : ''} onChange={(e) => flow.updateEdge(line.id, { label: e.target.value })} />}
              {cards.length === 1 && <button type="button" onClick={() => setEditing(cards[0]!.id)}>Edit text</button>}
              {cards.length > 0 && CARD_COLORS.map((c) => <button key={c} type="button" className={`swatch ${c}`} aria-label={`Colour ${c}`} aria-pressed={cards.every((n) => n.data.color === c)} onClick={() => cards.forEach((n) => flow.updateNodeData(n.id, { color: c }))} />)}
              <button type="button" onClick={() => void flow.deleteElements({ nodes: cards, edges: lines })}>Delete</button>
            </div>
          )}
        </div>
      </section>
    </Editing.Provider>
  );
}
