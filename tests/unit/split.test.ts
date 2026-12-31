import { expect, test } from 'vitest';
import { boxes, evenSpot, insert, move, nameOf, only, panesOf, readGrid, sidesOf, spotAt, spotsFor, without, type Grid } from '../../src/shared/split.ts';

const shape = (g: Grid) => g.columns.map((c) => c.panes);
/** Four screens, added the way the middle mouse button does it. */
const grow = (n: number) => { let g = only(1); for (let p = 2; p <= n; p++) g = insert(g, p, evenSpot(g, p - 1)!); return g; };

test('screens added one by one make halves and then quarters, and never more than four', () => {
  expect(shape(grow(2))).toEqual([[1], [2]]);
  expect(shape(grow(3))).toEqual([[1], [2, 3]]);
  const four = grow(4);
  expect(shape(four)).toEqual([[1, 4], [2, 3]]);
  expect(evenSpot(four, 1)).toBeNull();
  expect(panesOf(four).flatMap((p) => sidesOf(four, p))).toEqual([]);
  expect(spotsFor(four)).toEqual([]);
  expect(insert(four, 5, { pane: 1, side: 'left' })).toBe(four);
  expect([...boxes(four).values()].reduce((sum, b) => sum + b.width * b.height, 0)).toBe(100 * 100);
});

test('every place has a name, and none is offered twice', () => {
  expect(spotsFor(only(1)).map((s) => s.name)).toEqual(['Left half', 'Right half', 'Top half', 'Bottom half']);
  expect(spotsFor(grow(2)).map((s) => s.name)).toEqual(['Top left quarter', 'Bottom left quarter', 'Top right quarter', 'Bottom right quarter']);
  const stacked = insert(only(1), 2, { pane: 1, side: 'bottom' });
  expect(spotsFor(stacked).map((s) => s.name)).toEqual(['Left half', 'Right half']);
  expect(nameOf(only(1), 1)).toBe('Whole window');
  // Where it already is does not count as a place to go.
  expect(spotsFor(grow(2), 2).map((s) => s.name)).toEqual(['Left half', 'Top half', 'Bottom half']);
});

test('what is held over the window goes to the nearest free side, or on the screen in its middle', () => {
  const one = only(1);
  expect(spotAt(one, 2, 50)).toEqual({ pane: 1, side: 'left' });
  expect(spotAt(one, 97, 40)).toEqual({ pane: 1, side: 'right' });
  expect(spotAt(one, 50, 96)).toEqual({ pane: 1, side: 'bottom' });
  expect(spotAt(one, 50, 50)).toEqual({ pane: 1, side: 'over' });
  // Two columns are the most, so the outer edge of a half divides it instead.
  expect(spotAt(grow(2), 1, 20)).toEqual({ pane: 1, side: 'top' });
  expect(spotAt(grow(4), 99, 99)).toEqual({ pane: 3, side: 'over' });
  expect(spotAt(grow(2), 80, 50, 2)).toBeNull();
});

test('an open screen can move, change places, and close', () => {
  const two = grow(2);
  expect(shape(move(two, 2, { pane: 1, side: 'left' }))).toEqual([[2], [1]]);
  expect(shape(move(two, 2, { pane: 1, side: 'top' }))).toEqual([[2, 1]]);
  expect(shape(move(grow(4), 1, { pane: 3, side: 'over' }))).toEqual([[3, 4], [2, 1]]);
  expect(shape(without(grow(3), 1))).toEqual([[2, 3]]);
  expect(shape(without(grow(4), 4))).toEqual([[1], [2, 3]]);
});

test('a saved division is only used when it holds together', () => {
  const four = grow(4);
  expect(readGrid(JSON.parse(JSON.stringify(four)), [1, 2, 3, 4])).toEqual(four);
  expect(readGrid({ ...four, split: 2 }, [1, 2, 3, 4])!.split).toBe(25);
  for (const bad of [null, 'x', {}, { columns: [], split: 50 }, { columns: [{ panes: [1, 2, 3], row: 50 }], split: 50 }, { columns: [{ panes: [1, 1], row: 50 }], split: 50 }]) expect(readGrid(bad, [1])).toBeNull();
  expect(readGrid(four, [1, 2])).toBeNull();
});
