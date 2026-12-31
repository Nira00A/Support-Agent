import { Component, memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { boxes, evenSpot, insert, nameOf, panesOf, SHARE, spotAt, spotsFor, type Grid, type Spot } from '../../shared/split.ts';
import { swap, toast, useKey } from '../lib.ts';
import { activate, CHOOSE, closeOthers, closePane, FULL, movePane, offerSplit, openBeside, PaneContext, readPath, scrolls, setGrid, useOffer, useSplit, type Offer, type Pane } from '../panes.ts';
import { titleOf } from '../sections.ts';
import { Edge } from './Edge.tsx';
import { Icon } from './marks.tsx';
import { SectionStrip } from './TopBar.tsx';

const DATA = 'application/x-cobalt-page';
/** Pages with their own parts, such as Practice and its tabs, stay in place while those change. */
const WHOLE = ['practice', 'roadmap', 'notes', 'news', 'jobs', 'settings', 'posts', 'resumes', 'mistakes'];
type Draw = (screen: string, id: string) => ReactNode;

/** One to four screens, with borders that can be dragged and places to drop another one. */
export function Panes({ draw }: { draw: Draw }) {
  const { grid, panes, active } = useSplit();
  const holder = useRef<HTMLDivElement>(null);
  const many = panes.length > 1;
  const size = (name: string, value: number) => holder.current!.style.setProperty(name, `${value}%`);
  const order = panesOf(grid);
  useKey((e) => (e.ctrlKey || e.metaKey) && e.code === 'Backslash', () => { if (!openBeside(CHOOSE)) toast(FULL); });
  useEffect(() => {
    const pick = (e: KeyboardEvent) => {
      const id = (e.ctrlKey || e.metaKey) && !e.altKey ? order[Number(e.key) - 1] : undefined;
      if (id === undefined || !many) return;
      e.preventDefault();
      activate(id);
      holder.current?.querySelector<HTMLElement>(`[data-pane="${id}"] > main`)?.focus();
    };
    addEventListener('keydown', pick);
    return () => removeEventListener('keydown', pick);
  });
  const held = usePageDrag();
  usePageButtons();

  const across = (event: { clientX: number }) => { const b = holder.current!.getBoundingClientRect(); return ((event.clientX - b.left) / b.width) * 100; };
  const down = (event: { clientY: number }) => { const b = holder.current!.getBoundingClientRect(); return ((event.clientY - b.top) / b.height) * 100; };
  const two = grid.columns.length > 1;

  return (
    <div ref={holder} className={many ? 'panes many' : 'panes'} style={{ '--split': `${grid.split}%`, '--row-0': `${grid.columns[0]!.row}%`, '--row-1': `${grid.columns[1]?.row ?? 50}%` } as CSSProperties}>
      {/* Always in the same order, so that moving a screen never starts its page or video again. */}
      {[...panes].sort((a, b) => a.id - b.id).map((pane) => {
        const c = grid.columns.findIndex((x) => x.panes.includes(pane.id));
        const { panes: inColumn } = grid.columns[c]!;
        return <Screen key={pane.id} pane={pane} active={pane.id === active} many={many} column={c} two={two} row={inColumn.indexOf(pane.id)} rows={inColumn.length} place={nameOf(grid, pane.id)} draw={draw} />;
      })}
      {two && <Edge label="Width of the left side" className="pane-edge" more="ArrowRight" style={{ left: 'var(--split)' }} value={grid.split} least={SHARE.least} most={SHARE.most} first={50} unit="% of the width" at={(_, e) => across(e)} show={(_, v) => size('--split', v)} onChange={(v) => setGrid({ ...grid, split: v })} />}
      {grid.columns.map((c, i) => c.panes.length > 1 && (
        <Edge key={i} label={two ? `Height of the upper screen on the ${i ? 'right' : 'left'}` : 'Height of the upper screen'} className="pane-edge" more="ArrowDown" style={{ top: `var(--row-${i})`, left: i ? 'var(--split)' : 0, width: two ? (i ? 'calc(100% - var(--split))' : 'var(--split)') : '100%' }}
          value={c.row} least={SHARE.least} most={SHARE.most} first={50} unit="% of the height" at={(_, e) => down(e)} show={(_, v) => size(`--row-${i}`, v)} onChange={(v) => setGrid({ ...grid, columns: grid.columns.map((x, n) => (n === i ? { ...x, row: v } : x)) })} />
      ))}
      {held && <DropPlaces held={held} grid={grid} panes={panes} active={active} />}
      <SplitMenu grid={grid} panes={panes} />
    </div>
  );
}

const Screen = memo(function Screen({ pane, active, many, column, two, row, rows, place, draw }: { pane: Pane; active: boolean; many: boolean; column: number; two: boolean; row: number; rows: number; place: string; draw: Draw }) {
  const { screen, id } = readPath(pane.path);
  const main = useRef<HTMLElement>(null);
  const [foot, setFoot] = useState<HTMLElement | null>(null);
  const [named, setNamed] = useState({ path: '', title: '' });
  const page = WHOLE.includes(screen) ? screen : `${screen}/${id}`;
  useScrollMemory(main, page, pane.place);
  const context = useMemo(() => ({ id: pane.id, place: pane.place, active, foot, name: (title: string) => setNamed({ path: pane.path, title }) }), [pane.id, pane.place, pane.path, active, foot]);
  const title = named.path === pane.path && !WHOLE.includes(screen) ? named.title : titleOf(pane.path);
  const style = {
    left: column ? 'var(--split)' : 0, width: two ? (column ? 'calc(100% - var(--split))' : 'var(--split)') : '100%',
    top: row ? `var(--row-${column})` : 0, height: rows > 1 ? (row ? `calc(100% - var(--row-${column}))` : `var(--row-${column})`) : '100%',
    '--travel': pane.back ? -1 : 1,
  } as CSSProperties;
  const use = () => activate(pane.id);
  return (
    <PaneContext value={context}>
      <section className={`pane ${active ? 'active' : ''} ${column ? 'second' : ''} ${row ? 'lower' : ''}`} style={style} data-pane={pane.id} aria-label={many ? `${place}: ${title}` : undefined} onPointerDownCapture={use} onFocusCapture={use}>
        {many && (
          <header className="pane-bar" draggable data-moves={pane.id} title="Drag to move. Right-click for more places.">
            <Icon name="grip" size={14} /><b>{title}</b>
            <button type="button" className="icon-button" aria-label={`Close ${title}`} title="Close this screen" onClick={() => closePane(pane.id)}><Icon name="close" size={14} /></button>
          </header>
        )}
        <main ref={main} tabIndex={-1} aria-label={many ? title : undefined} className={['map', 'pad'].includes(screen) ? 'canvas-main' : undefined}>
          {!many && <SectionStrip screen={screen} id={id} />}
          <div key={page} className="travel"><Guard>{draw(screen, id)}</Guard></div>
        </main>
        <div ref={setFoot} className="pane-foot" />
      </section>
    </PaneContext>
  );
});

/** One page that fails does not take the others with it. */
class Guard extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  override render() {
    if (!this.state.error) return this.props.children;
    return <div className="page"><h1>This screen stopped working</h1><p>Your saved work is safe. Details: {this.state.error.message}</p><div className="actions"><button type="button" className="primary" onClick={() => { swap('today'); this.setState({ error: null }); }}>Open Today here</button></div></div>;
  }
}

/** Puts a page back where it was left. Content that loads late gets a moment to appear first. */
function useScrollMemory(main: React.RefObject<HTMLElement | null>, page: string, place: number) {
  const at = useRef(place);
  useLayoutEffect(() => { at.current = place; }, [place]);
  useEffect(() => {
    const el = main.current!;
    const save = () => scrolls.set(at.current, el.scrollTop);
    el.addEventListener('scroll', save, { passive: true });
    return () => el.removeEventListener('scroll', save);
  }, [main]);
  useLayoutEffect(() => {
    const el = main.current!;
    const wanted = scrolls.get(at.current) ?? 0;
    const until = performance.now() + 700;
    let frame = 0;
    const settle = () => {
      el.scrollTop = wanted;
      if (Math.abs(el.scrollTop - wanted) > 1 && performance.now() < until) frame = requestAnimationFrame(settle);
    };
    settle();
    const stop = () => cancelAnimationFrame(frame);
    el.addEventListener('wheel', stop, { passive: true, once: true });
    return () => { stop(); el.removeEventListener('wheel', stop); };
  }, [main, page]);
}

// ---------- Opening a page beside another ----------

interface Held { path: string; title: string; /** Set when an open screen is moved. */ moving?: number }

/** The page that a link, the bar of a screen or a note leads to. Every link in the app works the same way. */
function pageAt(target: EventTarget | null): Held | null {
  if (!(target instanceof Element)) return null;
  const bar = target.closest<HTMLElement>('[data-moves]');
  if (bar) return { path: '', title: bar.querySelector('b')?.textContent ?? '', moving: Number(bar.dataset['moves']) };
  const el = target.closest<HTMLElement>('a[href^="#/"], [data-page]');
  if (!el) return null;
  const path = el.dataset['page'] ?? el.getAttribute('href')!.slice(2);
  return { path, title: titleOf(path) };
}

/** Middle button: beside what is open. Right button: asks where. */
function usePageButtons() {
  useEffect(() => {
    const press = (e: MouseEvent) => { if (e.button === 1 && pageAt(e.target)) e.preventDefault(); };
    const middle = (e: MouseEvent) => {
      const page = e.button === 1 ? pageAt(e.target) : null;
      if (!page || page.moving !== undefined) return;
      e.preventDefault();
      if (!openBeside(page.path)) toast(FULL);
    };
    const right = (e: MouseEvent) => {
      const page = pageAt(e.target);
      if (!page) return;
      e.preventDefault();
      const from = (e.target as Element).getBoundingClientRect();
      const byKey = e.clientX === 0 && e.clientY === 0;
      // Otherwise the menu of the section would open again once this one closes.
      if (!byKey && document.activeElement instanceof HTMLElement && document.activeElement.closest('.top nav')) document.activeElement.blur();
      offerSplit({ path: page.path, title: page.title, ...(page.moving === undefined ? {} : { moving: page.moving }), x: byKey ? from.left : e.clientX, y: byKey ? from.bottom : e.clientY });
    };
    addEventListener('mousedown', press); addEventListener('auxclick', middle); addEventListener('contextmenu', right);
    return () => { removeEventListener('mousedown', press); removeEventListener('auxclick', middle); removeEventListener('contextmenu', right); };
  }, []);
}

/** What is being dragged now, if it is a page. */
function usePageDrag(): Held | null {
  const [held, setHeld] = useState<Held | null>(null);
  useEffect(() => {
    let timer = 0;
    const begin = (e: DragEvent) => {
      const page = pageAt(e.target);
      if (!page || !e.dataTransfer) return;
      e.dataTransfer.clearData();
      e.dataTransfer.setData(DATA, page.path);
      e.dataTransfer.effectAllowed = 'move';
      const chip = Object.assign(document.createElement('div'), { className: 'drag-chip', textContent: page.title });
      document.body.append(chip);
      e.dataTransfer.setDragImage(chip, 14, 16);
      offerSplit(null);
      // Covering the page in the same moment would end the drag, so this waits for the next one.
      timer = window.setTimeout(() => { chip.remove(); setHeld(page); });
    };
    const end = () => { clearTimeout(timer); document.querySelectorAll('.drag-chip').forEach((c) => c.remove()); setHeld(null); };
    addEventListener('dragstart', begin); addEventListener('dragend', end); addEventListener('drop', end);
    return () => { removeEventListener('dragstart', begin); removeEventListener('dragend', end); removeEventListener('drop', end); };
  }, []);
  return held;
}

/** Covers the window while a page is dragged, and shows where it would go. */
function DropPlaces({ held, grid, panes, active }: { held: Held; grid: Grid; panes: Pane[]; active: number }) {
  const [spot, setSpot] = useState<Spot | null>(null);
  const moving = held.moving ?? (panes.length > 1 ? panes.find((p) => p.path === held.path)?.id : undefined);
  const find = (e: React.DragEvent) => { const b = e.currentTarget.getBoundingClientRect(); return spotAt(grid, ((e.clientX - b.left) / b.width) * 100, ((e.clientY - b.top) / b.height) * 100, moving); };
  // Until it is held over a place, the one that keeps the window even is suggested.
  const idea = moving === undefined ? evenSpot(grid, active) : null;
  const at = spot ?? idea;
  const shown = at && preview(grid, at, moving, panes);
  return (
    <div className="drop-places" onDragOver={(e) => {
      e.preventDefault(); e.dataTransfer.dropEffect = 'move';
      const next = find(e);
      setSpot((old) => (old?.pane === next?.pane && old?.side === next?.side ? old : next));
    }} onDragLeave={() => setSpot(null)} onDrop={(e) => {
      e.preventDefault();
      const to = find(e);
      if (!to) return;
      if (moving === undefined) openBeside(held.path, to); else movePane(moving, to);
    }}>
      {shown && <div className={spot ? 'drop-here' : 'drop-here idea'} style={{ left: `${shown.box.left}%`, top: `${shown.box.top}%`, width: `${shown.box.width}%`, height: `${shown.box.height}%` }}><span><b>{spot ? shown.name : `Suggested: ${shown.name.toLowerCase()}`}</b><small>{shown.note ?? held.title}</small></span></div>}
      {!spot && <p>Drop it at a side to split the window, or in the middle of a screen to open it there.</p>}
    </div>
  );
}

function preview(grid: Grid, spot: Spot, moving: number | undefined, panes: Pane[]) {
  if (spot.side === 'over') {
    const { path } = panes.find((p) => p.id === spot.pane)!;
    const there = titleOf(path);
    return { box: boxes(grid).get(spot.pane)!, name: nameOf(grid, spot.pane), note: moving === undefined && path === CHOOSE ? undefined : moving === undefined ? `Opens here in place of ${there}` : `Changes places with ${there}` };
  }
  const place = spotsFor(grid, moving).find((s) => s.spot.pane === spot.pane && s.spot.side === spot.side);
  const after = place?.after ?? insert(grid, -1, spot);
  const box = boxes(after).get(place?.pane ?? -1);
  return box ? { box, name: nameOf(after, place?.pane ?? -1), note: undefined } : null;
}

/** The places as small pictures of the window. */
function SplitMenu({ grid, panes }: { grid: Grid; panes: Pane[] }) {
  const offer = useOffer();
  if (!offer) return null;
  return <Menu key={`${offer.path}:${offer.x}:${offer.y}`} offer={offer} grid={grid} panes={panes} />;
}

function Menu({ offer, grid, panes }: { offer: Offer; grid: Grid; panes: Pane[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState({ left: offer.x, top: offer.y });
  const back = useRef(document.activeElement);
  const close = () => { offerSplit(null); if (back.current instanceof HTMLElement) back.current.focus({ preventScroll: true }); };
  useLayoutEffect(() => {
    const el = box.current!;
    setAt({ left: Math.max(8, Math.min(offer.x, innerWidth - el.offsetWidth - 8)), top: Math.max(8, Math.min(offer.y, innerHeight - el.offsetHeight - 8)) });
    el.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }, [offer]);
  useEffect(() => {
    const away = (e: Event) => { if (!(e.target instanceof Node && box.current?.contains(e.target))) offerSplit(null); };
    addEventListener('pointerdown', away, true); addEventListener('blur', away); addEventListener('resize', away);
    return () => { removeEventListener('pointerdown', away, true); removeEventListener('blur', away); removeEventListener('resize', away); };
  }, []);
  const fresh = offer.path === CHOOSE;
  const moving = offer.moving ?? (fresh || panes.length < 2 ? undefined : panes.find((p) => p.path === offer.path)?.id);
  const places = spotsFor(grid, moving);
  const step = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const all = [...box.current!.querySelectorAll<HTMLElement>('button')];
    all[(all.indexOf(document.activeElement as HTMLElement) + by + all.length) % all.length]?.focus();
  };
  return (
    <div ref={box} className="split-menu" role="menu" aria-label={offer.title} style={{ left: at.left, top: at.top }} onKeyDown={step} onContextMenu={(e) => e.preventDefault()}>
      <b>{offer.title}</b>
      {!fresh && moving === undefined && <button type="button" role="menuitem" className="whole" onClick={() => { close(); openHere(offer.path); }}>Open here</button>}
      {places.length > 0 ? (
        <>
          <p>{moving === undefined ? fresh ? 'Where should the new screen go?' : 'Open in a split screen' : 'Move to'}</p>
          <div className="places">{places.map((p) => (
            <button key={p.name} type="button" role="menuitem" aria-label={p.name} title={p.name} onClick={() => { close(); if (moving === undefined) openBeside(offer.path, p.spot); else movePane(moving, p.spot); }}><Picture grid={p.after} on={p.pane} /></button>
          ))}</div>
        </>
      ) : <p>{moving === undefined ? FULL : 'Close a screen to make room for this one to move.'}</p>}
      {panes.length > 1 && <button type="button" role="menuitem" className="whole" onClick={() => { close(); closeOthers(); }}>Keep only the screen in use</button>}
      <small>You can also drag any link to a side of the window, or press the mouse wheel on it.</small>
    </div>
  );
}
const openHere = (path: string) => { location.hash = `#/${path}`; };

function Picture({ grid, on }: { grid: Grid; on: number }) {
  return (
    <svg viewBox="0 0 48 32" width="60" height="40" aria-hidden="true">
      {[...boxes(grid)].map(([pane, b]) => <rect key={pane} className={pane === on ? 'on' : undefined} x={b.left * 0.48 + 1} y={b.top * 0.32 + 1} width={b.width * 0.48 - 2} height={b.height * 0.32 - 2} rx="2.5" />)}
    </svg>
  );
}
