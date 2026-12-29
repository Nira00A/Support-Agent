import { addDays, localDay, type Day } from '../../shared/dates.ts';
import type { LeetProblem, LeetSolve, LeetState, Rating } from '../../shared/types.ts';
import type { Activity, Clock } from './activity.ts';
import type { ContentStore } from './content.ts';
import type { Db } from './database.ts';
import type { Reviews } from './reviews.ts';

const PREFIX = 'leetcode:';
/** Solves older than this count, but do not come back for review. A long history would bury the day. */
const REVIEW_WINDOW = 3;
export const LEETCODE_MINUTES = { easy: 20, medium: 35, hard: 50 } as const;

export interface AcceptedSubmission { titleSlug: string; title: string; timestamp?: string | number | undefined }

export class LeetCode {
  readonly #db: Db;
  readonly #content: ContentStore;
  readonly #activity: Activity;
  readonly #reviews: Reviews;
  readonly #now: Clock;
  constructor(parts: { db: Db; content: ContentStore; activity: Activity; reviews: Reviews; now: Clock }) {
    this.#db = parts.db;
    this.#content = parts.content;
    this.#activity = parts.activity;
    this.#reviews = parts.reviews;
    this.#now = parts.now;
  }

  state(): Omit<LeetState, 'user' | 'hasCookie' | 'sync'> {
    return {
      solved: this.solved(), due: this.due(localDay(this.#now())),
      lists: this.#db.all<{ id: number; title: string; slugs: string }>('SELECT id, title, slugs FROM leetcode_lists ORDER BY id').map((l) => ({ ...l, slugs: JSON.parse(l.slugs) as string[] })),
    };
  }

  solved(): LeetSolve[] {
    return this.#db.all<{ slug: string; title: string; day: Day; by_hand: number }>('SELECT slug, title, day, by_hand FROM leetcode_solves ORDER BY day DESC, slug').map(({ by_hand, ...r }) => ({ ...r, byHand: by_hand === 1 }));
  }

  /** Saves accepted submissions, oldest first, and returns how many were new. */
  record(submissions: readonly AcceptedSubmission[]): number {
    const today = localDay(this.#now());
    const known = new Map(this.solved().map((s) => [s.slug, s]));
    return this.#db.tx(() => {
      let added = 0;
      for (const s of [...submissions].sort((a, b) => Number(a.timestamp ?? 0) - Number(b.timestamp ?? 0))) {
        const slug = this.#check(s.titleSlug);
        const seen = known.get(slug);
        if (seen) {
          if (seen.byHand) this.#db.run('UPDATE leetcode_solves SET by_hand = 0 WHERE slug = ?', slug);
          continue;
        }
        const at = Number(s.timestamp);
        const day = at > 0 ? localDay(new Date(at * 1000)) : today;
        this.#add(slug, s.title, day > today ? today : day, false);
        known.set(slug, { slug, title: s.title, day, byHand: false });
        added++;
      }
      return added;
    });
  }

  mark(input: string, done: boolean): void {
    const slug = this.#check(input);
    const row = this.solved().find((s) => s.slug === slug);
    this.#db.tx(() => {
      if (done && !row) this.#add(slug, this.problem(slug)?.title ?? slug, localDay(this.#now()), true);
      if (!done && row) {
        if (!row.byHand) throw new Error('LeetCode reports this one as solved, so it stays ticked.');
        this.#db.run('DELETE FROM leetcode_solves WHERE slug = ?', slug);
        this.#activity.undo('leetcode-solved', slug, row.day);
        this.#reviews.forget(PREFIX + slug);
      }
    });
  }

  due(day: Day): string[] { return this.#reviews.due(day).filter((id) => id.startsWith(PREFIX)).map((id) => id.slice(PREFIX.length)); }

  review(input: string, rating: Rating): void {
    const slug = this.#check(input);
    this.#db.tx(() => {
      this.#reviews.rate(PREFIX + slug, rating);
      this.#activity.record('leetcode-reviewed', slug, this.title(slug));
    });
  }

  problem(slug: string): LeetProblem | undefined { return this.#content.leetcode.find((p) => p.slug === slug); }
  title(slug: string): string { return this.problem(slug)?.title ?? this.solved().find((s) => s.slug === slug)?.title ?? slug; }

  /** What is left of NeetCode 150, in its own order. */
  next(): LeetProblem[] {
    const done = new Set(this.solved().map((s) => s.slug));
    return this.#content.leetcode.filter((p) => p.nc150 && !p.premium && !done.has(p.slug));
  }

  saveList({ id, title, slugs }: { id?: number | undefined; title: string; slugs: readonly string[] }): number {
    const data = JSON.stringify([...new Set(slugs.map((s) => this.#check(s)))]);
    if (id === undefined) return Number(this.#db.run('INSERT INTO leetcode_lists (title, slugs) VALUES (?, ?)', title, data).lastInsertRowid);
    this.#db.run('UPDATE leetcode_lists SET title = ?, slugs = ? WHERE id = ?', title, data, id);
    return id;
  }

  removeList(id: number): void { this.#db.run('DELETE FROM leetcode_lists WHERE id = ?', id); }

  #add(slug: string, title: string, day: Day, byHand: boolean) {
    this.#db.run('INSERT INTO leetcode_solves VALUES (?, ?, ?, ?)', slug, title, day, byHand ? 1 : 0);
    this.#activity.record('leetcode-solved', slug, title, day);
    if (day >= addDays(localDay(this.#now()), -REVIEW_WINDOW)) this.#reviews.begin(PREFIX + slug, day);
  }

  #check(slug: string): string {
    if (!/^[a-z0-9-]{1,200}$/.test(slug)) throw new Error('That is not a LeetCode problem.');
    return slug;
  }
}
