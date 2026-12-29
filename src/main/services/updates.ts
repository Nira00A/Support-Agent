import type { SyncState } from '../../shared/types.ts';
import type { Clock } from './activity.ts';
import type { Db } from './database.ts';

const RETRY = 15 * 60_000;

/** When each source was last asked, and when that last worked. Kept in the database, so a restart changes nothing. */
export class Updates {
  readonly #db: Db;
  readonly #now: Clock;
  constructor(db: Db, now: Clock) { this.#db = db; this.#now = now; }

  get(source: string): SyncState {
    const row = this.#db.get<{ attempted_at: string | null; succeeded_at: string | null; error: string }>('SELECT attempted_at, succeeded_at, error FROM updates WHERE source = ?', source);
    return { attemptedAt: row?.attempted_at ?? null, succeededAt: row?.succeeded_at ?? null, error: row?.error ?? '' };
  }

  /** Due once `every` has passed since it last worked, and never within 15 minutes of the last try. */
  due(source: string, every: number): boolean {
    const now = this.#now().getTime();
    const passed = (at: string | null, wait: number) => { if (!at) return true; const gone = now - Date.parse(at); return gone >= wait || gone < 0; };
    const { attemptedAt, succeededAt } = this.get(source);
    return passed(succeededAt, every) && passed(attemptedAt, RETRY);
  }

  tried(source: string): void { this.#set(source, this.#now().toISOString(), null, ''); }
  worked(source: string): void { const at = this.#now().toISOString(); this.#set(source, at, at, ''); }
  failed(source: string, error: unknown): void { this.#set(source, this.#now().toISOString(), null, error instanceof Error ? error.message : String(error)); }
  forget(source: string): void { this.#db.run('DELETE FROM updates WHERE source = ?', source); }

  #set(source: string, attempted: string, succeeded: string | null, error: string) {
    this.#db.run(`INSERT INTO updates VALUES (?, ?, ?, ?)
      ON CONFLICT (source) DO UPDATE SET attempted_at = excluded.attempted_at, succeeded_at = COALESCE(excluded.succeeded_at, succeeded_at), error = excluded.error`, source, attempted, succeeded, error);
  }
}
