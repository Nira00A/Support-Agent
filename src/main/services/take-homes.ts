import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, join, relative } from 'node:path';
import { totalOf, verdictOf, type AreaScore, type Assessment, type Gap, type Seniority, type TakeHome, type TakeHomeSummary } from '../../shared/career.ts';
import type { QuestionMeta } from '../../shared/types.ts';
import type { Activity, Clock } from './activity.ts';
import type { ContentStore } from './content.ts';
import type { Db } from './database.ts';
import type { Mistakes } from './mistakes.ts';

const SKIP = new Set(['node_modules', '__pycache__', 'venv', 'env', 'dist', 'build', 'target', 'site-packages']);
const TEXT = new Set('.py .ipynb .md .txt .js .jsx .ts .tsx .mjs .json .jsonl .yaml .yml .toml .ini .cfg .sql .sh .ps1 .html .css .go .rs .java .kt .c .h .cpp .hpp .cs .rb .php .r .csv .dockerfile'.split(' '));
/** Files that tend to hold keys never leave the folder. */
const SECRET = /^\.|credential|secret|\.pem$|\.key$|token.*\.(json|txt)$/i;
const MOST_FILES = 200;
const FILE_LENGTH = 40_000;

interface Row { id: number; question_id: string | null; title: string; brief: string; answer: string; minutes: number; seniority: Seniority; started_at: string; handed_at: string | null; result: string | null }
export interface FoundFile { path: string; bytes: number; text: () => string }

/** Timed assignments, done in the owner's own editor and handed in from there. */
export class TakeHomes {
  readonly #db: Db;
  readonly #content: ContentStore;
  readonly #activity: Activity;
  readonly #mistakes: Mistakes;
  readonly #now: Clock;
  constructor(db: Db, content: ContentStore, activity: Activity, mistakes: Mistakes, now: Clock) { this.#db = db; this.#content = content; this.#activity = activity; this.#mistakes = mistakes; this.#now = now; }

  /** Ready to start, those for the role first. */
  library(role: string): QuestionMeta[] {
    const fits = (q: QuestionMeta) => Number(q.roles.length === 0 || q.roles.includes(role));
    return this.#content.index.questions.filter((q) => q.kind === 'take-home').sort((a, b) => fits(b) - fits(a) || a.level - b.level);
  }

  list(): TakeHomeSummary[] { return this.#db.all<Row>('SELECT * FROM take_homes ORDER BY id DESC').map(summary); }

  get(id: number): TakeHome {
    const row = this.#row(id);
    return { ...summary(row), brief: row.brief, dir: this.dir(id), files: this.files(id).map(({ path, bytes }) => ({ path, bytes })), answer: row.handed_at ? row.answer || null : null, result: row.result ? JSON.parse(row.result) as Assessment : null };
  }

  start(o: { question?: string | undefined; own?: { title: string; brief: string; answer: string } | undefined; minutes: number; seniority: Seniority }): number {
    const q = o.question ? this.#content.question(o.question) : null;
    if (!q && !o.own) throw new Error('Choose an assignment first.');
    const title = q ? q.title.replaceAll('`', '') : o.own!.title;
    const brief = q ? q.prompt : o.own!.brief;
    const answer = q ? q.answer.filter((p) => p.title !== 'Taught in').map((p) => `## ${p.title}\n${p.body}`).join('\n\n') : o.own!.answer;
    const id = Number(this.#db.run('INSERT INTO take_homes (question_id, title, brief, answer, minutes, seniority, started_at) VALUES (?, ?, ?, ?, ?, ?, ?)', q?.id ?? null, title, brief, answer, o.minutes, o.seniority, this.#now().toISOString()).lastInsertRowid);
    this.prepare(id);
    return id;
  }

  dir(id: number): string { return join(this.#db.dir, 'take-homes', `${id}-${this.#row(id).title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'assignment'}`); }

  /** The folder with the brief. Anything already written in it stays. */
  prepare(id: number): string {
    const row = this.#row(id);
    const dir = this.dir(id);
    mkdirSync(dir, { recursive: true });
    const put = (name: string, text: string) => { if (!existsSync(join(dir, name))) writeFileSync(join(dir, name), text); };
    put('BRIEF.md', `# ${row.title}\n\n${row.brief}\n\n---\nTime: ${row.minutes >= 60 ? `${Math.round(row.minutes / 6) / 10} hours` : `${row.minutes} minutes`}. Hand it in from Cobalt when you are done.\n`);
    put('NOTES.md', '# Notes for the reviewer\n\nHow to run it:\n\nWhat I decided and why:\n\nWhat I would do with more time:\n');
    return dir;
  }

  /** The owner's own files, without folders that tools fill, and without anything that looks like a key. */
  files(id: number): FoundFile[] {
    const root = this.dir(id);
    const found: FoundFile[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir).sort()) {
        if (found.length >= MOST_FILES) return;
        const file = join(dir, name);
        const info = lstatSync(file);
        if (info.isSymbolicLink() || SECRET.test(name)) continue;
        if (info.isDirectory()) { if (!SKIP.has(name)) walk(file); continue; }
        const path = relative(root, file).replaceAll('\\', '/');
        if (path === 'BRIEF.md' || !(TEXT.has(extname(name).toLowerCase()) || ['dockerfile', 'makefile'].includes(basename(name).toLowerCase()))) continue;
        found.push({ path, bytes: info.size, text: () => readFileSync(file, 'utf8').slice(0, FILE_LENGTH) });
      }
    };
    if (existsSync(root)) walk(root);
    return found;
  }

  handIn(id: number): void {
    const row = this.#row(id);
    if (row.handed_at) return;
    if (!this.files(id).some((f) => f.path !== 'NOTES.md')) throw new Error('There is nothing in the folder besides the brief and your notes yet.');
    this.#db.tx(() => {
      this.#db.run('UPDATE take_homes SET handed_at = ? WHERE id = ?', this.#now().toISOString(), id);
      this.#activity.record('take-home-done', String(id), `Take-home: ${row.title}`);
    });
  }

  review(id: number): { row: Row; files: FoundFile[] } { return { row: this.#row(id), files: this.files(id) }; }

  finish(id: number, r: { areas: AreaScore[]; summary: string; good: string[]; gaps: Gap[]; next: string; questions: string[] }): void {
    const total = totalOf(r.areas);
    this.#db.tx(() => {
      this.#db.run('UPDATE take_homes SET result = ? WHERE id = ?', JSON.stringify({ ...r, total, verdict: verdictOf(total) } satisfies Assessment), id);
      this.#mistakes.addGaps('take-home', id, r.gaps);
    });
  }

  /** Takes it off the list. The folder stays, since the work in it is the owner's. */
  remove(id: number): void { this.#db.run('DELETE FROM take_homes WHERE id = ?', id); }

  #row(id: number): Row {
    const row = this.#db.get<Row>('SELECT * FROM take_homes WHERE id = ?', id);
    if (!row) throw new Error('That assignment was deleted.');
    return row;
  }
}

function summary(r: Row): TakeHomeSummary {
  const result = r.result ? JSON.parse(r.result) as Assessment : null;
  return {
    id: r.id, title: r.title, question: r.question_id, minutes: r.minutes, seniority: r.seniority, status: result ? 'done' : r.handed_at ? 'handed-in' : 'running',
    startedAt: r.started_at, endsAt: new Date(Date.parse(r.started_at) + r.minutes * 60_000).toISOString(), handedAt: r.handed_at, total: result?.total ?? null, verdict: result?.verdict ?? '',
  };
}
