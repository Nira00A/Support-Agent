import type { Focus, LessonMeta, Playlist } from '../../shared/types.ts';
import type { Clock } from './activity.ts';
import type { ContentStore } from './content.ts';
import type { Db } from './database.ts';
import type { Learning } from './learning.ts';

const FOCUS_TARGETS = 5;
const FOCUS_SIZE = 12;
const COMMON = new Set(['a', 'an', 'and', 'the', 'for', 'to', 'of', 'in', 'on', 'my', 'me', 'be', 'with', 'how', 'get', 'learn', 'pass', 'ready', 'job', 'interview', 'interviews', 'round', 'build', 'understand', 'master', 'want', 'at', 'i', 'better', 'good', 'about', 'ai', 'engineer', 'engineering', 'model', 'models']);

/** Stars, playlists and the goal in focus. */
export class Collections {
  readonly #db: Db;
  readonly #content: ContentStore;
  readonly #learning: Learning;
  readonly #now: Clock;
  constructor(db: Db, content: ContentStore, learning: Learning, now: Clock) { this.#db = db; this.#content = content; this.#learning = learning; this.#now = now; }

  stars(kind: string): string[] { return this.#db.all<{ ref: string }>('SELECT ref FROM stars WHERE kind = ? ORDER BY at DESC', kind).map((r) => r.ref); }

  star(kind: string, ref: string, on: boolean): void {
    if (on) this.#db.run('INSERT INTO stars VALUES (?, ?, ?) ON CONFLICT DO NOTHING', kind, ref, this.#now().toISOString());
    else this.#db.run('DELETE FROM stars WHERE kind = ? AND ref = ?', kind, ref);
  }

  playlists(): Playlist[] {
    const items = this.#db.all<{ playlist_id: number; question_id: string }>('SELECT playlist_id, question_id FROM playlist_questions ORDER BY playlist_id, position');
    return this.#db.all<{ id: number; title: string }>('SELECT id, title FROM playlists ORDER BY id').map((p) => ({ ...p, questions: items.filter((i) => i.playlist_id === p.id).map((i) => i.question_id) }));
  }

  savePlaylist({ id, title, questions }: { id?: number | undefined; title: string; questions: readonly string[] }): number {
    return this.#db.tx(() => {
      const target = id ?? Number(this.#db.run('INSERT INTO playlists (title) VALUES (?)', title).lastInsertRowid);
      if (id !== undefined && Number(this.#db.run('UPDATE playlists SET title = ? WHERE id = ?', title, id).changes) === 0) throw new Error('That playlist no longer exists.');
      this.#db.run('DELETE FROM playlist_questions WHERE playlist_id = ?', target);
      [...new Set(questions)].forEach((q, i) => this.#db.run('INSERT INTO playlist_questions VALUES (?, ?, ?)', target, q, i));
      return target;
    });
  }

  removePlaylist(id: number): void { this.#db.run('DELETE FROM playlists WHERE id = ?', id); }

  focus(): Focus | null {
    const row = this.#db.get<{ goal: string; lessons: string }>('SELECT goal, lessons FROM focus WHERE id = 1');
    if (!row) return null;
    const lessons = (JSON.parse(row.lessons) as string[]).map((id) => this.#content.findLesson(id)).filter((l) => l !== undefined);
    const progress = this.#learning.allProgress(lessons.map((l) => l.id));
    return { goal: row.goal, steps: lessons.map((l) => { const p = progress.get(l.id)!; return { id: l.id, title: l.title, done: p.completed || p.known }; }) };
  }

  /** Finds the lessons closest to the goal, then what they need, and puts them in curriculum order. */
  setFocus(goal: string): Focus {
    const words = (goal.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => !COMMON.has(w)).map((w) => (w.length > 4 ? w.replace(/(ing|ers|er|s)$/, '') : w));
    const topics = new Map(this.#content.index.topics.map((t) => [t.id, t.title.toLowerCase()]));
    const onPath = new Set(this.#content.index.roles.flatMap((r) => r.stages.flatMap((s) => s.lessons)));
    const starts = (text: string, word: string) => new RegExp(`(^|[^a-z0-9])${word}`).test(text);
    const score = (l: LessonMeta) => {
      let total = 0;
      for (const w of words) total += (starts(l.title.toLowerCase(), w) ? 6 : 0) + (starts(topics.get(l.topic) ?? '', w) ? 2 : 0) + (starts(l.summary.toLowerCase(), w) ? 1 : 0);
      return total && total + (onPath.has(l.id) ? 3 : 0);
    };
    const ranked = this.#content.index.lessons.map((lesson) => ({ lesson, score: score(lesson) })).filter((r) => r.score >= 3).sort((a, b) => b.score - a.score);
    if (ranked.length === 0) throw new Error('No lesson matches that goal. Try naming a subject, such as RAG or agents.');
    const chosen = new Map<string, LessonMeta>();
    for (const { lesson } of ranked.slice(0, FOCUS_TARGETS)) {
      for (const id of [lesson.id, ...lesson.needs]) if (chosen.size < FOCUS_SIZE) chosen.set(id, this.#content.lesson(id));
    }
    const lessons = this.#content.index.lessons.filter((l) => chosen.has(l.id)).map((l) => l.id);
    this.#db.run('INSERT INTO focus VALUES (1, ?, ?) ON CONFLICT (id) DO UPDATE SET goal = excluded.goal, lessons = excluded.lessons', goal.trim(), JSON.stringify(lessons));
    return this.focus()!;
  }

  clearFocus(): void { this.#db.run('DELETE FROM focus'); }
}
