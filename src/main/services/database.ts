import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { DB_NAME } from './location.ts';

const KEEP_BACKUPS = 14;

/** Each entry runs once, in order. Never edit a released one; add another. */
const MIGRATIONS = [
  `
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;

  CREATE TABLE events (
    kind TEXT NOT NULL, ref TEXT NOT NULL, day TEXT NOT NULL,
    at TEXT NOT NULL, points INTEGER NOT NULL, title TEXT NOT NULL,
    PRIMARY KEY (day, kind, ref)
  ) STRICT;

  CREATE TABLE lessons (
    id TEXT PRIMARY KEY, title TEXT NOT NULL,
    read_at TEXT, completed_at TEXT, known INTEGER NOT NULL DEFAULT 0
  ) STRICT;

  CREATE TABLE quiz_attempts (
    id INTEGER PRIMARY KEY, lesson_id TEXT NOT NULL, at TEXT NOT NULL,
    score INTEGER NOT NULL, total INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX quiz_attempts_lesson ON quiz_attempts (lesson_id);

  CREATE TABLE answers (
    id INTEGER PRIMARY KEY, question_id TEXT NOT NULL, topic TEXT NOT NULL,
    at TEXT NOT NULL, rating TEXT NOT NULL, text TEXT NOT NULL
  ) STRICT;
  CREATE INDEX answers_question ON answers (question_id);
  CREATE INDEX answers_topic ON answers (topic, id);

  CREATE TABLE reviews (
    question_id TEXT PRIMARY KEY, step INTEGER NOT NULL, due_day TEXT, retired INTEGER NOT NULL DEFAULT 0
  ) STRICT;

  CREATE TABLE day_plans (day TEXT PRIMARY KEY, plan TEXT NOT NULL) STRICT;
  CREATE TABLE daily_questions (day TEXT PRIMARY KEY, question_id TEXT NOT NULL) STRICT;
  CREATE TABLE exercises (id TEXT PRIMARY KEY, passed_at TEXT NOT NULL) STRICT;

  CREATE TABLE platforms (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    domain TEXT NOT NULL, home TEXT NOT NULL, search TEXT NOT NULL
  ) STRICT;
  INSERT INTO platforms (name, domain, home, search) VALUES
    ('Naukri', 'naukri.com', 'https://www.naukri.com/', 'https://www.naukri.com/{role-slug}-jobs-in-{city-slug}'),
    ('LinkedIn', 'linkedin.com', 'https://www.linkedin.com/jobs/', 'https://www.linkedin.com/jobs/search/?keywords={role}&location={city}'),
    ('Indeed', 'indeed.com', 'https://in.indeed.com/', 'https://in.indeed.com/jobs?q={role}&l={city}'),
    ('Foundit', 'foundit.in', 'https://www.foundit.in/', ''),
    ('Instahyre', 'instahyre.com', 'https://www.instahyre.com/', ''),
    ('Wellfound', 'wellfound.com', 'https://wellfound.com/jobs', ''),
    ('Company site', '', '', '');

  CREATE TABLE applications (
    id INTEGER PRIMARY KEY AUTOINCREMENT, platform_id INTEGER NOT NULL REFERENCES platforms (id),
    company TEXT NOT NULL, role TEXT NOT NULL, status TEXT NOT NULL, applied_on TEXT,
    location TEXT NOT NULL, link TEXT NOT NULL, contact TEXT NOT NULL,
    next_step TEXT NOT NULL, next_step_on TEXT, notes TEXT NOT NULL, updated_on TEXT NOT NULL
  ) STRICT;
  CREATE INDEX applications_platform ON applications (platform_id);
  `,
];

export class DamagedDatabaseError extends Error {}
/** SQLITE_CORRUPT and SQLITE_NOTADB. Anything else, such as a locked file, is not damage. */
const DAMAGE_CODES = [11, 26];
const isDamage = (error: unknown) => DAMAGE_CODES.includes(((error as { errcode?: number }).errcode ?? 0) & 0xff);

export class Db {
  readonly dir: string;
  #db: DatabaseSync;

  private constructor(dir: string, db: DatabaseSync) {
    this.dir = dir;
    this.#db = db;
  }

  static open(dir: string, now = new Date(), migrations: readonly string[] = MIGRATIONS): Db {
    mkdirSync(join(dir, 'backups'), { recursive: true });
    const file = join(dir, DB_NAME);
    const existed = existsSync(file);
    let raw: DatabaseSync | undefined;
    try {
      raw = new DatabaseSync(file, { timeout: 5000 });
      const check = raw.prepare('PRAGMA quick_check(1)').get() as { quick_check: string };
      if (check.quick_check !== 'ok') throw new DamagedDatabaseError(check.quick_check);
      raw.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;');
    } catch (error) {
      raw?.close();
      if (existed && isDamage(error)) throw new DamagedDatabaseError('The database cannot be read.', { cause: error });
      throw error;
    }
    const db = new Db(dir, raw);
    try {
      db.#migrate(existed, now, migrations);
    } catch (error) {
      db.close();
      throw error;
    }
    return db;
  }

  #migrate(existed: boolean, now: Date, migrations: readonly string[]) {
    const version = (this.get<{ user_version: number }>('PRAGMA user_version'))!.user_version;
    if (version > migrations.length) throw new Error('This data was saved by a newer version of Cobalt. Install the latest version to open it.');
    if (version === migrations.length) return;
    if (existed && version > 0) this.backup(now, `before-update-${migrations.length}`);
    for (let i = version; i < migrations.length; i++) {
      this.tx(() => {
        this.#db.exec(migrations[i]!);
        this.#db.exec(`PRAGMA user_version = ${i + 1}`);
      });
    }
  }

  all<T>(sql: string, ...params: SQLInputValue[]): T[] { return this.#db.prepare(sql).all(...params) as T[]; }
  get<T>(sql: string, ...params: SQLInputValue[]): T | undefined { return this.#db.prepare(sql).get(...params) as T | undefined; }
  run(sql: string, ...params: SQLInputValue[]) { return this.#db.prepare(sql).run(...params); }

  tx<T>(work: () => T): T {
    if (this.#db.isTransaction) return work();
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      this.#db.exec('COMMIT');
      return result;
    } catch (error) {
      if (this.#db.isTransaction) this.#db.exec('ROLLBACK');
      throw error;
    }
  }

  /** Writes a complete copy, then removes the oldest beyond the last 14. */
  backup(now = new Date(), label = 'daily'): string {
    const stamp = now.toISOString().slice(0, 19).replaceAll(':', '-');
    const file = join(this.dir, 'backups', `cobalt-${stamp}-${label}.db`);
    const temp = `${file}.tmp`;
    rmSync(temp, { force: true });
    this.#db.prepare('VACUUM INTO ?').run(temp);
    renameSync(temp, file);
    for (const old of listBackups(this.dir).slice(KEEP_BACKUPS)) rmSync(join(this.dir, 'backups', old), { force: true });
    return file;
  }

  backupOncePerDay(now = new Date()): void {
    const day = now.toISOString().slice(0, 10);
    if (!listBackups(this.dir).some((f) => f.startsWith(`cobalt-${day}`) && f.endsWith('-daily.db'))) this.backup(now);
  }

  close(): void { if (this.#db.isOpen) this.#db.close(); }
}

/** Newest first. */
export function listBackups(dir: string): string[] {
  const folder = join(dir, 'backups');
  return existsSync(folder) ? readdirSync(folder).filter((f) => /^cobalt-.*\.db$/.test(f)).sort().reverse() : [];
}

/** Puts a backup in place of the closed database. The replaced file is kept beside the backups. */
export function restoreBackup(dir: string, name: string, now = new Date()): void {
  if (!listBackups(dir).includes(basename(name))) throw new Error('That backup no longer exists.');
  const file = join(dir, DB_NAME);
  const incoming = `${file}.restore`;
  copyFileSync(join(dir, 'backups', basename(name)), incoming);
  if (existsSync(file)) renameSync(file, join(dir, 'backups', `replaced-${now.toISOString().slice(0, 19).replaceAll(':', '-')}.db`));
  for (const extra of ['-wal', '-shm']) rmSync(file + extra, { force: true });
  renameSync(incoming, file);
}
