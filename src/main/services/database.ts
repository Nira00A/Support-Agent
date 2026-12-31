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
  `
  CREATE TABLE stars (kind TEXT NOT NULL, ref TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (kind, ref)) STRICT;
  CREATE TABLE playlists (id INTEGER PRIMARY KEY, title TEXT NOT NULL) STRICT;
  CREATE TABLE playlist_questions (
    playlist_id INTEGER NOT NULL REFERENCES playlists (id) ON DELETE CASCADE, question_id TEXT NOT NULL, position INTEGER NOT NULL,
    PRIMARY KEY (playlist_id, question_id)
  ) STRICT;
  CREATE TABLE focus (id INTEGER PRIMARY KEY CHECK (id = 1), goal TEXT NOT NULL, lessons TEXT NOT NULL) STRICT;

  CREATE TABLE custom_questions (id TEXT PRIMARY KEY, data TEXT NOT NULL, created_at TEXT NOT NULL) STRICT;

  CREATE TABLE leetcode_solves (slug TEXT PRIMARY KEY, title TEXT NOT NULL, day TEXT NOT NULL, by_hand INTEGER NOT NULL) STRICT;
  CREATE TABLE leetcode_lists (id INTEGER PRIMARY KEY, title TEXT NOT NULL, slugs TEXT NOT NULL) STRICT;

  CREATE TABLE calendar_events (
    id INTEGER PRIMARY KEY, title TEXT NOT NULL, starts_on TEXT NOT NULL, ends_on TEXT NOT NULL,
    progress INTEGER NOT NULL, color TEXT NOT NULL, details TEXT NOT NULL
  ) STRICT;

  CREATE TABLE courses (id INTEGER PRIMARY KEY, title TEXT NOT NULL, playlist TEXT NOT NULL, starts_on TEXT, ends_on TEXT) STRICT;
  CREATE TABLE course_videos (
    course_id INTEGER NOT NULL REFERENCES courses (id) ON DELETE CASCADE, id TEXT NOT NULL, title TEXT NOT NULL, position INTEGER NOT NULL,
    seconds REAL NOT NULL DEFAULT 0, duration REAL NOT NULL DEFAULT 0, watched INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (course_id, id)
  ) STRICT;

  CREATE TABLE hackathons (
    id TEXT PRIMARY KEY, site TEXT NOT NULL, title TEXT NOT NULL, url TEXT NOT NULL, starts_on TEXT, ends_on TEXT NOT NULL,
    place TEXT NOT NULL, online INTEGER NOT NULL, themes TEXT NOT NULL, prize TEXT NOT NULL,
    own INTEGER NOT NULL DEFAULT 0, joined INTEGER NOT NULL DEFAULT 0, ideas TEXT NOT NULL DEFAULT '[]', seen_on TEXT NOT NULL
  ) STRICT;
  CREATE INDEX hackathons_ends ON hackathons (ends_on);
  CREATE TABLE hackathon_steps (
    id INTEGER PRIMARY KEY, hackathon_id TEXT NOT NULL REFERENCES hackathons (id) ON DELETE CASCADE,
    text TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, position INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX hackathon_steps_hackathon ON hackathon_steps (hackathon_id);

  CREATE TABLE editions (day TEXT PRIMARY KEY, fetched_at TEXT NOT NULL, summary TEXT NOT NULL, failed TEXT NOT NULL) STRICT;
  CREATE TABLE articles (
    id TEXT PRIMARY KEY, day TEXT NOT NULL, position INTEGER NOT NULL, source TEXT NOT NULL, title TEXT NOT NULL, url TEXT NOT NULL,
    excerpt TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '', lessons TEXT NOT NULL DEFAULT '[]', body TEXT NOT NULL DEFAULT ''
  ) STRICT;
  CREATE INDEX articles_day ON articles (day, position);

  CREATE TABLE updates (source TEXT PRIMARY KEY, attempted_at TEXT, succeeded_at TEXT, error TEXT NOT NULL DEFAULT '') STRICT;

  CREATE TABLE chats (id TEXT PRIMARY KEY, title TEXT NOT NULL, updated_at TEXT NOT NULL) STRICT;
  CREATE TABLE messages (
    id INTEGER PRIMARY KEY, chat_id TEXT NOT NULL REFERENCES chats (id) ON DELETE CASCADE, role TEXT NOT NULL, text TEXT NOT NULL, added TEXT NOT NULL DEFAULT '[]'
  ) STRICT;
  CREATE INDEX messages_chat ON messages (chat_id);
  CREATE TABLE claude_calls (id INTEGER PRIMARY KEY, day TEXT NOT NULL, kind TEXT NOT NULL, ok INTEGER NOT NULL) STRICT;
  CREATE INDEX claude_calls_day ON claude_calls (day);
  `,
  `
  CREATE TABLE hackathon_workflows (hackathon_id TEXT PRIMARY KEY, cards TEXT NOT NULL, lines TEXT NOT NULL) STRICT;
  `,
  `
  ALTER TABLE messages ADD COLUMN agent TEXT NOT NULL DEFAULT 'claude';
  ALTER TABLE claude_calls ADD COLUMN agent TEXT NOT NULL DEFAULT 'claude';
  INSERT INTO settings SELECT 'agentsTold', '["claude"]' FROM settings WHERE key = 'claudeTold' AND value = 'true';
  `,
  `
  CREATE TABLE interviews (
    id INTEGER PRIMARY KEY, kind TEXT NOT NULL, round TEXT NOT NULL, title TEXT NOT NULL, role TEXT NOT NULL, seniority TEXT NOT NULL, minutes INTEGER NOT NULL,
    day TEXT NOT NULL, questions TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'running', company TEXT NOT NULL DEFAULT '', board TEXT NOT NULL DEFAULT '', result TEXT
  ) STRICT;
  CREATE TABLE interview_turns (
    id INTEGER PRIMARY KEY, interview_id INTEGER NOT NULL REFERENCES interviews (id) ON DELETE CASCADE, who TEXT NOT NULL, text TEXT NOT NULL, seconds INTEGER NOT NULL DEFAULT 0, question INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX interview_turns_interview ON interview_turns (interview_id);

  CREATE TABLE mistakes (
    id INTEGER PRIMARY KEY, source TEXT NOT NULL, ref TEXT NOT NULL, title TEXT NOT NULL, topic TEXT NOT NULL, gap TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', added_on TEXT NOT NULL,
    UNIQUE (source, ref)
  ) STRICT;
  INSERT INTO mistakes (source, ref, title, topic, gap, added_on)
    SELECT 'question', question_id, '', topic, '', substr(at, 1, 10) FROM answers WHERE id IN (SELECT MAX(id) FROM answers GROUP BY question_id) AND rating <> 'solid';

  CREATE TABLE take_homes (
    id INTEGER PRIMARY KEY, question_id TEXT, title TEXT NOT NULL, brief TEXT NOT NULL, answer TEXT NOT NULL, minutes INTEGER NOT NULL, seniority TEXT NOT NULL,
    started_at TEXT NOT NULL, handed_at TEXT, result TEXT
  ) STRICT;
  CREATE TABLE sheets (lesson_id TEXT PRIMARY KEY, data TEXT NOT NULL) STRICT;
  CREATE TABLE projects (role TEXT PRIMARY KEY, started_on TEXT, link TEXT NOT NULL DEFAULT '', ticks TEXT NOT NULL DEFAULT '{}') STRICT;
  CREATE TABLE company_plans (
    id INTEGER PRIMARY KEY, company TEXT NOT NULL, role TEXT NOT NULL, seniority TEXT NOT NULL, interview_on TEXT, starts_on TEXT NOT NULL, posting TEXT NOT NULL, body TEXT NOT NULL, done TEXT NOT NULL DEFAULT '[]'
  ) STRICT;
  CREATE TABLE posts (id INTEGER PRIMARY KEY, day TEXT NOT NULL, text TEXT NOT NULL, wishes TEXT NOT NULL, picture TEXT, shots TEXT NOT NULL DEFAULT '[]', shared_on TEXT) STRICT;
  CREATE TABLE resumes (id INTEGER PRIMARY KEY, name TEXT NOT NULL, text TEXT NOT NULL, added_on TEXT NOT NULL) STRICT;
  CREATE TABLE resume_matches (
    id INTEGER PRIMARY KEY, resume_id INTEGER NOT NULL REFERENCES resumes (id) ON DELETE CASCADE, title TEXT NOT NULL, day TEXT NOT NULL, data TEXT NOT NULL
  ) STRICT;

  ALTER TABLE applications ADD COLUMN resume_id INTEGER REFERENCES resumes (id) ON DELETE SET NULL;
  ALTER TABLE applications ADD COLUMN reached TEXT NOT NULL DEFAULT '';
  ALTER TABLE applications ADD COLUMN replied_on TEXT;
  UPDATE applications SET reached = CASE WHEN status = 'saved' THEN '' WHEN status IN ('assessment', 'interview', 'offer') THEN status ELSE 'applied' END;
  `,
  `
  ALTER TABLE stars ADD COLUMN due_day TEXT;
  ALTER TABLE stars ADD COLUMN every INTEGER NOT NULL DEFAULT 3;
  ALTER TABLE resumes ADD COLUMN file TEXT NOT NULL DEFAULT '';
  ALTER TABLE resumes ADD COLUMN study TEXT;
  ALTER TABLE resumes ADD COLUMN jobs TEXT;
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
