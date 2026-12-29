import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DataLocation, type MoveHooks } from '../../src/main/services/location.ts';
import { tempDir } from './helpers.ts';

let root: string, home: string, pointer: string, location: DataLocation;
const hooks = (extra: Partial<MoveHooks> = {}): MoveHooks => ({ close: vi.fn(), open: vi.fn(), discard: vi.fn(async () => {}), ...extra });
const read = (...p: string[]) => readFileSync(join(...p), 'utf8');

beforeEach(() => {
  root = tempDir();
  home = join(root, 'Cobalt');
  pointer = join(root, 'appdata', 'location.json');
  location = new DataLocation(pointer, home);
  mkdirSync(join(home, 'daily'), { recursive: true });
  writeFileSync(join(home, 'cobalt.db'), 'database');
  writeFileSync(join(home, 'daily', '2026-12-29.md'), 'नोट्स');
});

describe('finding the data folder', () => {
  it('is new when nothing exists yet', () => {
    expect(new DataLocation(pointer, join(root, 'fresh')).resolve()).toEqual({ status: 'new', dir: join(root, 'fresh') });
  });
  it('reports a missing folder and creates nothing, as when a drive is unplugged', () => {
    const gone = join(root, 'E', 'Cobalt');
    location.use(gone);
    expect(location.resolve()).toEqual({ status: 'missing', dir: gone });
    expect(existsSync(join(root, 'E'))).toBe(false);
  });
  it('falls back to the default folder when the pointer file is unreadable', () => {
    location.use(home);
    writeFileSync(pointer, '{ half');
    expect(location.resolve()).toEqual({ status: 'ready', dir: home });
    expect(new DataLocation(pointer, join(root, 'none')).resolve().status).toBe('missing');
  });
});

describe('checking a new folder', () => {
  it('uses a Cobalt folder inside a folder that has other files', () => {
    mkdirSync(join(root, 'D'));
    writeFileSync(join(root, 'D', 'photo.jpg'), 'x');
    expect(location.check(join(root, 'D'))).toMatchObject({ status: 'ok', target: join(root, 'D', 'Cobalt'), files: 2 });
  });
  it('refuses the same folder, a folder inside it, and a file', () => {
    expect(location.check(home)).toMatchObject({ status: 'refused', reason: expect.stringContaining('already') });
    expect(location.check(join(home, 'new'))).toMatchObject({ status: 'refused', reason: expect.stringContaining('outside') });
    writeFileSync(join(root, 'file.txt'), 'x');
    expect(location.check(join(root, 'file.txt'))).toMatchObject({ status: 'refused' });
  });
  it('refuses when Cobalt already exists there with other files', () => {
    mkdirSync(join(root, 'D', 'Cobalt'), { recursive: true });
    writeFileSync(join(root, 'D', 'Cobalt', 'other.txt'), 'x');
    expect(location.check(join(root, 'D'))).toMatchObject({ status: 'refused', reason: expect.stringContaining('empty') });
  });
  it('works while the current folder is missing, so another can be chosen', () => {
    location.use(join(root, 'E', 'Cobalt'));
    expect(location.check(home)).toEqual({ status: 'existing', target: home });
    expect(location.check(join(root, 'D'))).toMatchObject({ status: 'ok', files: 0 });
  });
  it('recognises existing Cobalt data', () => {
    mkdirSync(join(root, 'D'));
    writeFileSync(join(root, 'D', 'cobalt.db'), 'older');
    expect(location.check(join(root, 'D'))).toEqual({ status: 'existing', target: join(root, 'D') });
  });
});

describe('moving the data folder', () => {
  it('copies everything, switches, then discards the original', async () => {
    const h = hooks();
    const target = join(root, 'D', 'deep', 'Cobalt');
    expect(await location.move(target, h)).toEqual({ dir: target, oldKept: false });
    expect(read(target, 'cobalt.db')).toBe('database');
    expect(read(target, 'daily', '2026-12-29.md')).toBe('नोट्स');
    expect(location.resolve()).toEqual({ status: 'ready', dir: target });
    expect(h.open).toHaveBeenCalledExactlyOnceWith(target);
    expect(h.discard).toHaveBeenCalledExactlyOnceWith(home);
  });

  it('keeps using the original when a copy fails midway', async () => {
    let copies = 0;
    const h = hooks({ copy: async (a, b) => { if (++copies === 2) throw new Error('Device unplugged'); await copyFile(a, b); } });
    await expect(location.move(join(root, 'D'), h)).rejects.toThrow(/still in .*Device unplugged/);
    expect(location.resolve()).toEqual({ status: 'ready', dir: home });
    expect(read(home, 'cobalt.db')).toBe('database');
    expect(existsSync(join(root, 'D'))).toBe(false);
    expect(h.open).toHaveBeenCalledExactlyOnceWith(home);
    expect(h.discard).not.toHaveBeenCalled();
  });

  it('never leaves something that looks like finished data while copying', async () => {
    const seen: boolean[] = [];
    await location.move(join(root, 'D'), hooks({ copy: async (a, b) => { seen.push(existsSync(join(root, 'D', 'cobalt.db'))); await copyFile(a, b); } }));
    expect(seen).toEqual([false, false]);
  });

  it('keeps using the original when a copied file differs, and leaves an existing empty folder in place', async () => {
    mkdirSync(join(root, 'D'));
    const h = hooks({ copy: async (_a, b) => writeFileSync(b, 'corrupt') });
    await expect(location.move(join(root, 'D'), h)).rejects.toThrow(/did not copy correctly/);
    expect(location.resolve().dir).toBe(home);
    expect(readdirSync(join(root, 'D'))).toEqual([]);
  });

  it('still succeeds when the old folder cannot be discarded', async () => {
    const h = hooks({ discard: async () => { throw new Error('No Recycle Bin'); } });
    expect(await location.move(join(root, 'D'), h)).toEqual({ dir: join(root, 'D'), oldKept: true });
    expect(read(home, 'cobalt.db')).toBe('database');
  });
});
