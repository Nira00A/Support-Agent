import { createContext, useContext, useSyncExternalStore } from 'react';
import { evenSpot, insert, move, only, panesOf, readGrid, without, type Grid, type Spot } from '../shared/split.ts';

/** One page in the past of a screen. Its number leads to where it was scrolled to. */
interface Step { path: string; place: number }
/** One of up to four screens in the window. Each has its own address and its own way back. */
export interface Pane extends Step { id: number; past: Step[]; back: boolean }
export interface Split { grid: Grid; panes: Pane[]; active: number }

/** The page that asks what an empty screen should show. */
export const CHOOSE = 'choose';
export const FULL = 'Four screens is the most. Close one first, or drag the page onto the one it should replace.';
const SAVED = 'panes';
const pathOf = (hash: string) => hash.replace(/^#?\/?/, '') || 'today';
export function readPath(path: string): { screen: string; id: string } {
  const [, screen = 'today', id = ''] = path.match(/^([a-z-]+)\/?(.*)$/) ?? [];
  try { return { screen, id: decodeURIComponent(id) }; } catch { return { screen, id }; }
}

let nextPlace = 1;
/** Where each page was scrolled to when it was left. */
export const scrolls = new Map<number, number>();
const paneOn = (id: number, path: string): Pane => ({ id, path, place: nextPlace++, past: [], back: false });

function start(): Split {
  const path = pathOf(location.hash);
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED) ?? 'null') as { grid: unknown; active: number; panes: { id: number; path: string }[] } | null;
    const panes = saved?.panes.filter((p) => Number.isInteger(p.id) && typeof p.path === 'string') ?? [];
    const grid = saved && panes.length > 1 ? readGrid(saved.grid, panes.map((p) => p.id)) : null;
    if (grid) return { grid, panes: panes.map((p) => paneOn(p.id, p.path)), active: panes.some((p) => p.id === saved!.active) ? saved!.active : panes[0]!.id };
  } catch { /* It starts whole again. */ }
  return { grid: only(1), panes: [paneOn(1, path)], active: 1 };
}

let split = start();
const listeners = new Set<() => void>();
const subscribe = (changed: () => void) => { listeners.add(changed); return () => { listeners.delete(changed); }; };
export const useSplit = () => useSyncExternalStore(subscribe, () => split);
const activePane = () => split.panes.find((p) => p.id === split.active)!;

/** The address of the window is that of the screen in use, so every link in the app works in it. */
function show(next: Split): void {
  split = next;
  const { path } = activePane();
  if (pathOf(location.hash) !== path) history.replaceState(null, '', `#/${path}`);
  // A window that is not divided opens on Today the next time. A divided one comes back as it was.
  if (split.panes.length > 1) localStorage.setItem(SAVED, JSON.stringify({ grid: split.grid, active: split.active, panes: split.panes.map(({ id, path: at }) => ({ id, path: at })) }));
  else localStorage.removeItem(SAVED);
  listeners.forEach((l) => l());
}
const change = (id: number, to: (pane: Pane) => Pane, active = split.active) => show({ ...split, active, panes: split.panes.map((p) => (p.id === id ? to(p) : p)) });

function visit(id: number, path: string, active = split.active): void {
  change(id, (p) => (p.path === path ? p : { ...p, path, place: nextPlace++, past: [...p.past.slice(-49), { path: p.path, place: p.place }], back: false }), active);
}
addEventListener('hashchange', () => { const path = pathOf(location.hash); if (path !== activePane().path) visit(split.active, path); });
show(split);

export const go = (path: string) => visit(split.active, path);
/** Changes a tab without adding a step to go back through. */
export const swap = (path: string) => change(split.active, (p) => ({ ...p, path }));
export function goBack(parent = 'today'): void {
  change(split.active, (p) => {
    const before = p.past.at(-1);
    return before ? { ...p, ...before, past: p.past.slice(0, -1), back: true } : { ...p, path: parent };
  });
}
/** Goes on from that page, on whichever screen it is. False when it is not open any more. */
export function goFrom(screen: string, path: string): boolean {
  const on = (p: Pane | undefined) => p && readPath(p.path).screen === screen;
  const pane = on(activePane()) ? activePane() : split.panes.find(on);
  if (pane) visit(pane.id, path);
  return Boolean(pane);
}

export const activate = (id: number) => { if (id !== split.active && split.panes.some((p) => p.id === id)) show({ ...split, active: id }); };
export const setGrid = (grid: Grid) => show({ ...split, grid });

export function closePane(id: number): void {
  if (split.panes.length < 2) return;
  const grid = without(split.grid, id);
  show({ grid, panes: split.panes.filter((p) => p.id !== id), active: split.active === id ? panesOf(grid)[0]! : split.active });
}
export const closeOthers = () => show({ grid: only(split.active), panes: [activePane()], active: split.active });

/** Moves a screen that is open already. */
export function movePane(id: number, spot: Spot): void { show({ ...split, grid: move(split.grid, id, spot), active: id }); }

const add = (path: string, spot: Spot): boolean => {
  const id = Math.max(...split.panes.map((p) => p.id)) + 1;
  const grid = insert(split.grid, id, spot);
  if (grid === split.grid) return false;
  show({ grid, panes: [...split.panes, paneOn(id, path)], active: id });
  return true;
};

const OPPOSITE = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' } as const;
/** Opens a page beside the others. Without a place, it goes where the window stays even. False when four are open. */
export function openBeside(path: string, spot?: Spot): boolean {
  const open = path === CHOOSE ? undefined : split.panes.find((p) => p.path === path);
  if (open && split.panes.length === 1) {
    // The only screen goes to that half, and the other half asks what it should show.
    if (spot?.side === 'over') return true;
    return add(CHOOSE, { pane: open.id, side: OPPOSITE[spot?.side ?? 'left'] });
  }
  if (open) { if (spot) movePane(open.id, spot); else activate(open.id); return true; }
  const at = spot ?? evenSpot(split.grid, split.active);
  if (!at) return false;
  if (at.side === 'over') { visit(at.pane, path, at.pane); return true; }
  return add(path, at);
}

/** What a page knows about the screen it is on. */
export interface Place { id: number; place: number; active: boolean; /** Below the page, for its note. */ foot: HTMLElement | null; name: (title: string) => void }
export const PaneContext = createContext<Place>({ id: 0, place: 0, active: true, foot: null, name: () => {} });
export const usePane = () => useContext(PaneContext);

// ---------- The menu that offers the places ----------

export interface Offer { path: string; title: string; /** Set for a screen that is open and may move. */ moving?: number; x: number; y: number }
let offer: Offer | null = null;
const offered = new Set<() => void>();
export const offerSplit = (next: Offer | null) => { offer = next; offered.forEach((l) => l()); };
export const useOffer = () => useSyncExternalStore((l) => { offered.add(l); return () => { offered.delete(l); }; }, () => offer);
