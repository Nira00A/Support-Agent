import { localDay, type Day } from '../../shared/dates.ts';
import type { Gap, Mistake, MistakeSource } from '../../shared/career.ts';
import { REVIEW_STEPS } from '../../shared/scoring.ts';
import type { Rating } from '../../shared/types.ts';
import type { Activity, Clock } from './activity.ts';
import type { ContentStore } from './content.ts';
import type { Db } from './database.ts';
import type { Reviews } from './reviews.ts';

interface Row { id: number; source: MistakeSource; ref: string; title: string; topic: string; gap: string; note: string; added_on: Day; step: number | null; due_day: Day | null; retired: number | null }

/** A question already has its own review, so its entry here shares that one. */
const KEY = "CASE source WHEN 'question' THEN ref ELSE 'mistake/' || id END";
const keyOf = (row: { id: number; source: string; ref: string }) => (row.source === 'question' ? row.ref : `mistake/${row.id}`);

/** Everything that went wrong once, until it has been right after 1, 3, 7 and 21 days. */
export class Mistakes {
  readonly #db: Db;
  readonly #content: ContentStore;
  readonly #reviews: Reviews;
  readonly #activity: Activity;
  readonly #now: Clock;
  constructor(db: Db, content: ContentStore, reviews: Reviews, activity: Activity, now: Clock) { this.#db = db; this.#content = content; this.#reviews = reviews; this.#activity = activity; this.#now = now; }

  list(): Mistake[] {
    return this.#rows().flatMap((r): Mistake[] => {
      const question = r.source === 'question' ? this.#content.findQuestion(r.ref) : undefined;
      if (r.source === 'question' && !question) return [];
      const [lesson = ''] = r.ref.split('#');
      return [{
        id: r.id, source: r.source, title: question?.title ?? r.title, topic: r.topic, gap: r.gap, note: r.note, addedOn: r.added_on, due: r.retired ? null : r.due_day,
        step: r.retired ? REVIEW_STEPS.length : r.step ?? 0, fixed: r.retired === 1,
        route: r.source === 'question' ? `question/${r.ref}` : r.source === 'quiz' ? `lesson/${lesson}` : r.source === 'interview' ? `interview/${lesson}` : r.source === 'take-home' ? `take-homes/${lesson}` : r.topic ? 'practice' : '',
      }];
    });
  }

  /** Weak points to look at today, without questions, which are in the plan already. */
  due(day: Day): Mistake[] { return this.list().filter((m) => m.source !== 'question' && !m.fixed && m.due !== null && m.due <= day); }

  /** Something went wrong again, or for the first time. Either way it starts from the beginning. */
  add(source: MistakeSource, ref: string, m: { title: string; topic: string; gap: string }): number {
    const today = localDay(this.#now());
    return this.#db.tx(() => {
      const { id } = this.#db.get<{ id: number }>(`INSERT INTO mistakes (source, ref, title, topic, gap, added_on) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT (source, ref) DO UPDATE SET title = excluded.title, topic = excluded.topic, gap = CASE excluded.gap WHEN '' THEN gap ELSE excluded.gap END RETURNING id`, source, ref, m.title, this.#content.topic(m.topic) ? m.topic : '', m.gap, today)!;
      if (source !== 'question') this.#reviews.rate(`mistake/${id}`, 'missed');
      return id;
    });
  }

  addOwn(m: { title: string; topic: string; gap: string }): number { return this.add('own', `${this.#now().toISOString()}-${Math.random().toString(36).slice(2, 8)}`, m); }

  addGaps(source: 'interview' | 'take-home', id: number, gaps: readonly Gap[]): void { gaps.forEach((g, i) => this.add(source, `${id}#${i + 1}`, { title: g.title, topic: g.topic, gap: g.detail })); }

  /** What was right this time moves one step on, when it is due. */
  passed(source: MistakeSource, ref: string): void {
    const row = this.#rows().find((r) => r.source === source && r.ref === ref);
    if (row) this.rate(row.id, 'solid');
  }

  rate(id: number, rating: Rating): void {
    const row = this.#row(id);
    if (row.source === 'question') throw new Error('Answer the question itself, and its place here follows.');
    this.#db.tx(() => {
      this.#reviews.rate(keyOf(row), rating);
      if (this.#row(id).retired && !row.retired) this.#activity.record('mistake-fixed', String(id), row.title);
    });
  }

  note(id: number, text: string): void { this.#row(id); this.#db.run('UPDATE mistakes SET note = ? WHERE id = ?', text, id); }

  remove(id: number): void {
    const row = this.#row(id);
    this.#db.tx(() => {
      this.#db.run('DELETE FROM mistakes WHERE id = ?', id);
      if (row.source !== 'question') this.#reviews.forget(keyOf(row));
    });
  }

  #rows(): Row[] {
    return this.#db.all<Row>(`SELECT m.id, m.source, m.ref, m.title, m.topic, m.gap, m.note, m.added_on, r.step, r.due_day, r.retired
      FROM mistakes m LEFT JOIN reviews r ON r.question_id = ${KEY} ORDER BY COALESCE(r.retired, 0), r.due_day, m.id DESC`);
  }

  #row(id: number): Row {
    const row = this.#rows().find((r) => r.id === id);
    if (!row) throw new Error('That mistake is not in your notebook any more.');
    return row;
  }
}
