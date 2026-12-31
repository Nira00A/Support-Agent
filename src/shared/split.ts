/** How the window is divided: one or two columns, each with one or two screens. That makes halves and quarters, as in Windows. */
export interface Column { panes: number[]; /** The height of the upper screen, in percent. */ row: number }
export interface Grid { columns: Column[]; /** The width of the left column, in percent. */ split: number }
export type Side = 'left' | 'right' | 'top' | 'bottom';
/** Beside a screen, or on it. */
export interface Spot { pane: number; side: Side | 'over' }
export interface Box { left: number; top: number; width: number; height: number }

export const MOST_PANES = 4;
export const SHARE = { least: 25, most: 75 };
export const share = (percent: number) => Math.min(SHARE.most, Math.max(SHARE.least, percent));

export const only = (pane: number): Grid => ({ columns: [{ panes: [pane], row: 50 }], split: 50 });
export const panesOf = (grid: Grid) => grid.columns.flatMap((c) => c.panes);

/** The sides of a screen where another one still fits. A new column always gets the full height. */
export function sidesOf(grid: Grid, pane: number): Side[] {
  const column = grid.columns.find((c) => c.panes.includes(pane));
  if (!column) return [];
  return [...(grid.columns.length < 2 ? ['left', 'right'] as const : []), ...(column.panes.length < 2 ? ['top', 'bottom'] as const : [])];
}

/** Without that screen. The ones next to it take its room. */
export function without(grid: Grid, pane: number): Grid {
  return { ...grid, columns: grid.columns.map((c) => ({ ...c, panes: c.panes.filter((p) => p !== pane) })).filter((c) => c.panes.length > 0) };
}

/** With a new screen at that side of another. */
export function insert(grid: Grid, pane: number, { pane: beside, side }: Spot): Grid {
  if (side === 'over' || !sidesOf(grid, beside).includes(side)) return grid;
  if (side === 'left' || side === 'right') {
    const added = { panes: [pane], row: 50 };
    return { split: 50, columns: side === 'left' ? [added, ...grid.columns] : [...grid.columns, added] };
  }
  return { ...grid, columns: grid.columns.map((c) => (c.panes.includes(beside) ? { row: 50, panes: side === 'top' ? [pane, beside] : [beside, pane] } : c)) };
}

/** Moves an open screen beside another, or lets the two change places. */
export function move(grid: Grid, pane: number, spot: Spot): Grid {
  if (pane === spot.pane) return grid;
  if (spot.side === 'over') return { ...grid, columns: grid.columns.map((c) => ({ ...c, panes: c.panes.map((p) => (p === pane ? spot.pane : p === spot.pane ? pane : p)) })) };
  const rest = without(grid, pane);
  return sidesOf(rest, spot.pane).includes(spot.side) ? insert(rest, pane, spot) : grid;
}

/** Where each screen is, in percent of the whole. */
export function boxes(grid: Grid): Map<number, Box> {
  const found = new Map<number, Box>();
  const two = grid.columns.length > 1;
  grid.columns.forEach((c, i) => c.panes.forEach((pane, r) => {
    const both = c.panes.length > 1;
    found.set(pane, {
      left: i ? grid.split : 0, width: two ? (i ? 100 - grid.split : grid.split) : 100,
      top: r ? c.row : 0, height: both ? (r ? 100 - c.row : c.row) : 100,
    });
  }));
  return found;
}

/** What to call the place of a screen. */
export function nameOf(grid: Grid, pane: number): string {
  const column = grid.columns.findIndex((c) => c.panes.includes(pane));
  const { panes } = grid.columns[column]!;
  const row = panes.length > 1 ? (panes[0] === pane ? 'top' : 'bottom') : '';
  const side = grid.columns.length > 1 ? (column ? 'right' : 'left') : '';
  if (!row && !side) return 'Whole window';
  const name = [row, side].filter(Boolean).join(' ');
  return `${name[0]!.toUpperCase()}${name.slice(1)} ${row && side ? 'quarter' : 'half'}`;
}

/** Every place where one more screen fits, or where an open one can go. */
export function spotsFor(grid: Grid, moving?: number): { spot: Spot; name: string; after: Grid; pane: number }[] {
  const rest = moving === undefined ? grid : without(grid, moving);
  const pane = moving ?? -1;
  const now = JSON.stringify(grid.columns.map((c) => c.panes));
  const found = new Map<string, { spot: Spot; name: string; after: Grid; pane: number }>();
  for (const beside of panesOf(rest)) for (const side of ['left', 'right', 'top', 'bottom'] as const) {
    if (!sidesOf(rest, beside).includes(side)) continue;
    const after = insert(rest, pane, { pane: beside, side });
    const shape = JSON.stringify(after.columns.map((c) => c.panes));
    if (shape !== now && !found.has(shape)) found.set(shape, { spot: { pane: beside, side }, name: nameOf(after, pane), after, pane });
  }
  return [...found.values()];
}

/** The place that keeps the window even: first two halves, then the half that is not divided yet. */
export function evenSpot(grid: Grid, active: number): Spot | null {
  if (grid.columns.length < 2) return { pane: grid.columns[0]!.panes[0]!, side: 'right' };
  const single = grid.columns.filter((c) => c.panes.length < 2);
  const column = single.find((c) => c.panes.includes(active)) ?? single[0];
  return column ? { pane: column.panes[0]!, side: 'bottom' } : null;
}

/** Where something held over the window would go. `x` and `y` are in percent. The middle of a screen means on it. */
export function spotAt(grid: Grid, x: number, y: number, moving?: number): Spot | null {
  for (const [pane, b] of boxes(grid)) {
    if (x < b.left || x > b.left + b.width || y < b.top || y > b.top + b.height) continue;
    if (pane === moving) return null;
    const [u, v] = [(x - b.left) / b.width, (y - b.top) / b.height];
    const sides = sidesOf(moving === undefined ? grid : without(grid, moving), pane);
    if (!sides.length || (Math.abs(u - 0.5) < 0.17 && Math.abs(v - 0.5) < 0.17)) return { pane, side: 'over' };
    const away = { left: u, right: 1 - u, top: v, bottom: 1 - v };
    return { pane, side: sides.reduce((best, s) => (away[s] < away[best] ? s : best)) };
  }
  return null;
}

/** Reads a saved division. Anything that does not hold together counts as none. */
export function readGrid(value: unknown, known: readonly number[]): Grid | null {
  const { columns, split } = (value ?? {}) as Partial<Grid>;
  if (!Array.isArray(columns) || columns.length < 1 || columns.length > 2 || typeof split !== 'number') return null;
  if (!columns.every((c) => Array.isArray(c?.panes) && c.panes.length >= 1 && c.panes.length <= 2 && typeof c.row === 'number')) return null;
  const all = columns.flatMap((c) => c.panes);
  if (all.length !== known.length || new Set(all).size !== all.length || !all.every((p) => known.includes(p))) return null;
  return { split: share(split), columns: columns.map((c) => ({ panes: [...c.panes], row: share(c.row) })) };
}
