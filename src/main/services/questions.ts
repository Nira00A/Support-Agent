import { randomBytes } from 'node:crypto';
import type { Level, ProblemKind, Question } from '../../shared/types.ts';
import type { Clock } from './activity.ts';
import type { ContentStore } from './content.ts';
import type { Db } from './database.ts';
import type { Reviews } from './reviews.ts';

export interface QuestionDraft {
  title: string; topic: string; kind: ProblemKind; level: Level; minutes: number; prompt: string; answer: string; followUps?: string | undefined; mistakes?: string | undefined;
  /** For problems solved in the editor. */
  starter?: string | undefined; tests?: string | undefined;
}
export type StoredQuestion = Question & { starter?: string; tests?: string };

const plain = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Questions Claude wrote for the owner. They join the bundled ones, and are always labelled. */
export class Questions {
  readonly #db: Db;
  readonly #content: ContentStore;
  readonly #reviews: Reviews;
  readonly #now: Clock;
  constructor(db: Db, content: ContentStore, reviews: Reviews, now: Clock) {
    this.#db = db; this.#content = content; this.#reviews = reviews; this.#now = now;
    this.#publish();
  }

  #all(): StoredQuestion[] { return this.#db.all<{ data: string }>('SELECT data FROM custom_questions ORDER BY created_at, id').map((r) => JSON.parse(r.data) as StoredQuestion); }
  #publish() { this.#content.setExtra(this.#all()); }

  count(): number { return this.#db.get<{ n: number }>('SELECT COUNT(*) AS n FROM custom_questions')!.n; }

  stored(id: string): StoredQuestion | undefined {
    const row = this.#db.get<{ data: string }>('SELECT data FROM custom_questions WHERE id = ?', id);
    return row && JSON.parse(row.data) as StoredQuestion;
  }

  add(drafts: readonly QuestionDraft[], lesson?: string): { added: string[]; repeated: number } {
    const known = new Set(this.#content.index.questions.map((q) => plain(q.title)));
    const linked = lesson && this.#content.findLesson(lesson);
    const added: string[] = [];
    this.#db.tx(() => {
      for (const d of drafts) {
        if (!plain(d.title) || known.has(plain(d.title))) continue;
        known.add(plain(d.title));
        const coding = d.kind === 'coding' && Boolean(d.tests);
        const id = `claude/${plain(d.title).replaceAll(' ', '-').slice(0, 50).replace(/-$/, '')}-${randomBytes(3).toString('hex')}`;
        const question: StoredQuestion = {
          id, origin: 'claude', title: d.title.trim(), topic: this.#content.topic(d.topic) ? d.topic : linked ? linked.topic : 'scenarios', kind: d.kind, level: d.level, minutes: Math.min(180, Math.max(1, Math.round(d.minutes))),
          roles: [], tags: [], lessons: linked ? [linked.id] : [], prompt: d.prompt,
          answer: [{ title: 'Answer', body: d.answer }, ...(d.followUps?.trim() ? [{ title: 'Follow-ups', body: d.followUps }] : []), ...(d.mistakes?.trim() ? [{ title: 'Common wrong answers', body: d.mistakes }] : [])],
          ...(coding ? { coding: true, starter: d.starter ?? '', tests: d.tests! } : {}),
        };
        this.#db.run('INSERT INTO custom_questions VALUES (?, ?, ?)', id, JSON.stringify(question), this.#now().toISOString());
        added.push(id);
      }
    });
    this.#publish();
    return { added, repeated: drafts.length - added.length };
  }

  remove(id: string): void {
    if (!this.stored(id)) throw new Error('Only questions written by Claude can be deleted.');
    this.#db.tx(() => {
      this.#db.run('DELETE FROM custom_questions WHERE id = ?', id);
      this.#db.run('DELETE FROM playlist_questions WHERE question_id = ?', id);
      this.#db.run("DELETE FROM stars WHERE kind = 'question' AND ref = ?", id);
      this.#reviews.forget(id);
    });
    this.#publish();
  }
}
