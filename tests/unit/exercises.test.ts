import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectEditors, openInEditor } from '../../src/main/services/exercises.ts';
import { content, contentDir, setup } from './helpers.ts';

const python = ['python3', 'python'].find((p) => spawnSync(p, ['-c', 'import numpy']).status === 0);
const check = (dir: string) => spawnSync(python!, ['check.py'], { cwd: dir, encoding: 'utf8' });

describe('exercise folders', () => {
  it('never overwrites work in progress', () => {
    const { exercises } = setup();
    const dir = exercises.prepare('rope');
    writeFileSync(join(dir, 'submission.py'), '# my work');
    exercises.prepare('rope');
    expect(readFileSync(join(dir, 'submission.py'), 'utf8')).toBe('# my work');
    expect(() => exercises.prepare('../rope')).toThrow(/Unknown/);
  });

  it.skipIf(!python)('fails the starter, passes the solution, and records the pass once', () => {
    const { exercises, activity } = setup();
    const dir = exercises.prepare('rope');
    expect(check(dir)).toMatchObject({ status: 1, stdout: expect.stringContaining('Not implemented yet') });
    expect(exercises.collect()).toEqual([]);
    copyFileSync(join(contentDir, 'exercises', 'rope', 'solution.py'), join(dir, 'submission.py'));
    expect(check(dir)).toMatchObject({ status: 0, stdout: expect.stringContaining('Cobalt will pick this up') });
    expect(exercises.collect()).toEqual(['rope']);
    expect(exercises.collect()).toEqual([]);
    expect(activity.days('2026-12-29', '2026-12-29')).toEqual([{ day: '2026-12-29', points: 2 }]);
  });

  it.skipIf(!python)('passes every reference solution', { timeout: 120_000 }, () => {
    const { exercises } = setup();
    for (const { id } of content().index.exercises) {
      const dir = exercises.prepare(id);
      copyFileSync(join(contentDir, 'exercises', id, 'solution.py'), join(dir, 'submission.py'));
      const run = check(dir);
      expect(run.status, `${id}: ${run.stdout}${run.stderr}`).toBe(0);
    }
    expect(exercises.collect()).toHaveLength(51);
  });
});

describe('editors', () => {
  it('finds Antigravity first', () => {
    const found = detectEditors({ LOCALAPPDATA: 'L', ProgramFiles: 'P' }, (p) => /Antigravity\.exe$|P.*Code\.exe$/.test(p));
    expect(found.map((e) => e.name)).toEqual(['Antigravity', 'VS Code']);
    expect(detectEditors({}, () => true)).toEqual([]);
  });
  it('refuses an editor that is not there', () => expect(() => openInEditor('/nope/editor', '/')).toThrow(/not found/));
});

describe('custom maps', () => {
  it('saves, lists with live progress, and removes', () => {
    const s = setup();
    const path = s.learning.map(s.settings.get()).slice(0, 2);
    const size = path.flatMap((x) => x.levels).length;
    const id = s.roadmaps.create('My plan', path);
    const map = s.roadmaps.get(id);
    expect(map.nodes).toHaveLength(size);
    expect(map.edges).toHaveLength(size - 1);
    s.roadmaps.save({ ...map, title: 'Renamed', nodes: [...map.nodes, { id: 't', kind: 'text', ref: '', label: 'Revise', color: 'gold', done: true, x: 0, y: 0 }] });
    expect(s.roadmaps.list((l) => l === map.nodes[0]!.ref)).toMatchObject([{ id, title: 'Renamed', nodes: size + 1, done: 2 }]);
    expect(readdirSync(join(s.db.dir, 'roadmaps'))).toEqual([`${id}.json`]);
    s.roadmaps.remove(id);
    expect(s.roadmaps.list(() => false)).toEqual([]);
  });
  it('shows an unreadable file and refuses ids that leave the folder', () => {
    const s = setup();
    const id = s.roadmaps.create('X');
    writeFileSync(join(s.db.dir, 'roadmaps', `${id}.json`), '{ broken');
    expect(s.roadmaps.list(() => false)[0]!.title).toMatch(/Unreadable/);
    for (const bad of ['../cobalt', '..\\x', '']) expect(() => s.roadmaps.remove(bad)).toThrow(/Invalid/);
    expect(existsSync(join(s.db.dir, 'cobalt.db'))).toBe(true);
  });
});
