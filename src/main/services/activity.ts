import { localDay, type Day } from '../../shared/dates.ts';
import { POINTS, streak, type EventKind } from '../../shared/scoring.ts';
import type { ActivityDay, ActivityEvent } from '../../shared/types.ts';
import type { Db } from './database.ts';

export type Clock = () => Date;

/** The one list behind the activity squares, the streak and the level. */
export class Activity {
  readonly #db: Db;
  readonly #now: Clock;
  constructor(db: Db, now: Clock) { this.#db = db; this.#now = now; }

  /** The day is fixed here, so a later change of time zone cannot move it. */
  record(kind: EventKind, ref: string, title: string, day: Day = localDay(this.#now())): boolean {
    const result = this.#db.run(
      'INSERT INTO events (kind, ref, day, at, points, title) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
      kind, ref, day, this.#now().toISOString(), POINTS[kind], title,
    );
    return Number(result.changes) > 0;
  }

  /** Takes back something ticked by mistake. */
  undo(kind: EventKind, ref: string, day: Day): void { this.#db.run('DELETE FROM events WHERE kind = ? AND ref = ? AND day = ?', kind, ref, day); }

  total(): number { return this.#db.get<{ n: number | null }>('SELECT SUM(points) AS n FROM events')!.n ?? 0; }

  days(from: Day, to: Day): ActivityDay[] {
    return this.#db.all<ActivityDay>('SELECT day, SUM(points) AS points FROM events WHERE day BETWEEN ? AND ? GROUP BY day ORDER BY day', from, to);
  }

  day(day: Day): ActivityEvent[] {
    return this.#db.all<ActivityEvent>('SELECT kind, ref, title, at, points FROM events WHERE day = ? ORDER BY at, kind', day);
  }

  streak(today: Day): number {
    return streak(new Set(this.#db.all<{ day: Day }>('SELECT DISTINCT day FROM events').map((r) => r.day)), today);
  }
}
