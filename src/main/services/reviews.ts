import { addDays, localDay, type Day } from '../../shared/dates.ts';
import { REVIEW_STEPS } from '../../shared/scoring.ts';
import type { Rating } from '../../shared/types.ts';
import type { Clock } from './activity.ts';
import type { Db } from './database.ts';

/** Brings things back after 1, 3, 7 and 21 days. Questions and LeetCode problems share it. */
export class Reviews {
  readonly #db: Db;
  readonly #now: Clock;
  constructor(db: Db, now: Clock) { this.#db = db; this.#now = now; }

  due(day: Day): string[] {
    return this.#db.all<{ question_id: string }>('SELECT question_id FROM reviews WHERE retired = 0 AND due_day <= ? ORDER BY due_day, question_id', day).map((r) => r.question_id);
  }

  /** Starts the schedule. Something already on it keeps its place. */
  begin(id: string, from: Day): void {
    this.#db.run('INSERT INTO reviews VALUES (?, 0, ?, 0) ON CONFLICT DO NOTHING', id, addDays(from, REVIEW_STEPS[0]));
  }

  rate(id: string, rating: Rating): void {
    const today = localDay(this.#now());
    const row = this.#db.get<{ step: number; due_day: Day | null; retired: number }>('SELECT step, due_day, retired FROM reviews WHERE question_id = ?', id);
    const save = (step: number, due: Day | null, retired: boolean) => this.#db.run(
      `INSERT INTO reviews VALUES (?, ?, ?, ?)
       ON CONFLICT (question_id) DO UPDATE SET step = excluded.step, due_day = excluded.due_day, retired = excluded.retired`,
      id, step, due, retired ? 1 : 0);
    if (rating !== 'solid') return void save(0, addDays(today, REVIEW_STEPS[0]), false);
    // A good answer counts only once it is due. Repeating it early proves little.
    if (!row || row.retired || !row.due_day || row.due_day > today) return;
    const next = REVIEW_STEPS[row.step + 1];
    save(row.step + 1, next ? addDays(today, next) : null, next === undefined);
  }

  forget(id: string): void { this.#db.run('DELETE FROM reviews WHERE question_id = ?', id); }
}
