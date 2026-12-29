import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, isAbsolute, join } from 'node:path';
import type { ExerciseView } from '../../shared/api.ts';
import type { Editor, ExerciseMeta } from '../../shared/types.ts';
import type { Activity, Clock } from './activity.ts';
import type { ContentStore } from './content.ts';
import type { Db } from './database.ts';
import type { StoredQuestion } from './questions.ts';

const WRITTEN = 'claude/';
const folderOf = (id: string) => id.replace('/', '-');
const CHECK_FILES = ['meta.json', 'tests.py', 'fixtures.json', 'support.py'];

export class Exercises {
  readonly #db: Db;
  readonly #content: ContentStore;
  readonly #activity: Activity;
  readonly #checkScript: string;
  readonly #written: (id: string) => StoredQuestion | undefined;
  readonly #now: Clock;

  constructor(parts: { db: Db; content: ContentStore; activity: Activity; checkScript: string; written: (id: string) => StoredQuestion | undefined; now: Clock }) {
    this.#db = parts.db;
    this.#content = parts.content;
    this.#activity = parts.activity;
    this.#checkScript = parts.checkScript;
    this.#written = parts.written;
    this.#now = parts.now;
  }

  passed(): string[] { return this.#db.all<{ id: string }>('SELECT id FROM exercises').map((r) => r.id); }

  view(id: string): ExerciseView {
    const meta = this.#meta(id);
    const read = (name: string) => { const file = join(this.#source(id), name); return existsSync(file) ? readFileSync(file, 'utf8') : ''; };
    return { ...meta, passed: this.passed().includes(id), problem: read('problem.md'), hints: read('hints.md'), solution: read('solution.py'), notes: read('notes.md') };
  }

  /** Creates the exercise folder. Work already in submission.py is never touched. */
  prepare(id: string): string {
    if (id.startsWith(WRITTEN)) return this.#prepareWritten(id);
    const meta = this.#meta(id);
    const source = this.#source(id);
    const dir = join(this.#db.dir, 'exercises', id);
    const checks = join(dir, 'checks');
    mkdirSync(checks, { recursive: true });
    for (const name of CHECK_FILES) if (existsSync(join(source, name))) copyFileSync(join(source, name), join(checks, name));
    copyFileSync(join(this.#content.dir, 'harness', 'practice_check.py'), join(checks, 'practice_check.py'));
    copyFileSync(this.#checkScript, join(dir, 'check.py'));
    writeFileSync(join(dir, 'README.md'),
      `# ${meta.title}\n\nWrite your code in \`submission.py\`, then run:\n\n\`\`\`\npython check.py\n\`\`\`\n\n${readFileSync(join(source, 'problem.md'), 'utf8')}`);
    if (!existsSync(join(dir, 'submission.py'))) copyFileSync(join(source, 'starter.py'), join(dir, 'submission.py'));
    return dir;
  }

  /** A problem Claude wrote: its tests sit beside the answer, where they can be read before they run. */
  #prepareWritten(id: string): string {
    const problem = this.#written(id);
    if (!problem?.tests) throw new Error('That problem is not solved in the editor.');
    const dir = join(this.#db.dir, 'exercises', folderOf(id));
    mkdirSync(dir, { recursive: true });
    copyFileSync(join(dirname(this.#checkScript), 'problem-check.py'), join(dir, 'check.py'));
    writeFileSync(join(dir, 'tests.py'), problem.tests);
    writeFileSync(join(dir, 'README.md'), `# ${problem.title}\n\nWritten by Claude. Read \`tests.py\` before you run it.\n\nWrite your code in \`submission.py\`, then run:\n\n\`\`\`\npython check.py\n\`\`\`\n\n${problem.prompt}\n`);
    if (!existsSync(join(dir, 'submission.py'))) writeFileSync(join(dir, 'submission.py'), problem.starter ?? '');
    return dir;
  }

  /** Looks for new passes saved by check.py and records them. */
  collect(): string[] {
    const done = new Set(this.passed());
    const all = [...this.#content.index.exercises, ...this.#content.index.questions.filter((q) => q.coding)];
    return all.filter((e) => !done.has(e.id) && this.#hasPassed(e.id)).map((e) => {
      this.#db.tx(() => {
        this.#db.run('INSERT INTO exercises VALUES (?, ?) ON CONFLICT DO NOTHING', e.id, this.#now().toISOString());
        this.#activity.record('exercise-passed', e.id, e.title);
      });
      return e.id;
    });
  }

  #hasPassed(id: string): boolean {
    const file = join(this.#db.dir, 'exercises', folderOf(id), 'result.json');
    if (!existsSync(file)) return false;
    try { return (JSON.parse(readFileSync(file, 'utf8')) as { ok?: unknown }).ok === true; } catch { return false; }
  }

  #meta(id: string): ExerciseMeta {
    const meta = this.#content.index.exercises.find((e) => e.id === id);
    if (!meta) throw new Error(`Unknown exercise: ${id}`);
    return meta;
  }

  #source(id: string) { return join(this.#content.dir, 'exercises', this.#meta(id).id); }
}

/** Editors in their usual Windows folders, with Antigravity first. */
export function detectEditors(env: NodeJS.ProcessEnv = process.env, exists: (path: string) => boolean = existsSync): Editor[] {
  const roots = [env['LOCALAPPDATA'] && join(env['LOCALAPPDATA'], 'Programs'), env['ProgramFiles']].filter((r): r is string => Boolean(r));
  const known: [string, string[]][] = [
    ['Antigravity', ['Antigravity', 'Antigravity.exe']],
    ['VS Code', ['Microsoft VS Code', 'Code.exe']],
    ['Cursor', ['cursor', 'Cursor.exe']],
    ['Windsurf', ['Windsurf', 'Windsurf.exe']],
  ];
  return known.flatMap(([name, parts]) => {
    const path = roots.map((root) => join(root, ...parts)).find(exists);
    return path ? [{ name, path }] : [];
  });
}

export function checkEditor(path: string): void {
  if (!isAbsolute(path) || !existsSync(path) || !statSync(path).isFile()) throw new Error('That editor was not found. Choose it again in Settings.');
  if (process.platform === 'win32' && extname(path).toLowerCase() !== '.exe') throw new Error('Choose the editor\'s .exe file.');
}

/** Starts the editor without a shell, so nothing in a folder name can run as a command. */
export function openInEditor(editor: string, dir: string): Promise<void> {
  checkEditor(editor);
  return new Promise((resolve, reject) => {
    const env = { ...process.env };
    delete env['ELECTRON_RUN_AS_NODE'];
    const child = spawn(editor, [dir], { detached: true, stdio: 'ignore', shell: false, env });
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}
