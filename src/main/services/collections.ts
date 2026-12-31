import { addDays, localDay, type Day } from '../../shared/dates.ts';
import { AGAIN_DAYS } from '../../shared/scoring.ts';
import { AGAIN_KINDS, type AgainKind, type Focus, type LessonMeta, type Playlist, type StackItem } from '../../shared/types.ts';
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

  /** Something to do again also gets a day to come back. Starring it once more only moves that day. */
  star(kind: string, ref: string, on: boolean, days?: number): void {
    if (!on) return void this.#db.run('DELETE FROM stars WHERE kind = ? AND ref = ?', kind, ref);
    const again = (AGAIN_KINDS as readonly string[]).includes(kind);
    if (again && !this.#describe(kind as AgainKind, ref)) throw new Error('That is not in Cobalt any more.');
    const every = days ?? AGAIN_DAYS;
    this.#db.run('INSERT INTO stars (kind, ref, at, due_day, every) VALUES (?, ?, ?, ?, ?) ON CONFLICT (kind, ref) DO UPDATE SET due_day = excluded.due_day, every = excluded.every',
      kind, ref, this.#now().toISOString(), again ? addDays(localDay(this.#now()), every) : null, every);
  }

  /** Everything starred to be done again, whatever it is, with what is due first. */
  stack(): StackItem[] {
    return this.#db.all<{ kind: AgainKind; ref: string; at: string; due_day: Day | null; every: number }>(`SELECT * FROM stars WHERE kind IN (${AGAIN_KINDS.map(() => '?').join(', ')}) ORDER BY due_day IS NULL, due_day, at DESC`, ...AGAIN_KINDS).flatMap((r) => {
      const about = this.#describe(r.kind, r.ref);
      return about ? [{ kind: r.kind, ref: r.ref, ...about, addedOn: localDay(new Date(r.at)), due: r.due_day, every: r.every }] : [];
    });
  }

  dueAgain(day: Day): StackItem[] { return this.stack().filter((i) => i.due !== null && i.due <= day); }

  /** What to call it and where to find it, or nothing when it no longer exists. */
  #describe(kind: AgainKind, ref: string): Pick<StackItem, 'title' | 'detail' | 'route'> | null {
    const c = this.#content;
    if (kind === 'question') { const q = c.findQuestion(ref); return q ? { title: q.title, detail: c.topic(q.topic)?.title ?? '', route: `question/${ref}` } : null; }
    if (kind === 'leetcode') { const p = c.leetcode.find((x) => x.slug === ref); return { title: p?.title ?? this.#titleOf(ref), detail: p ? `${p.pattern}, ${p.difficulty}` : '', route: `leetcode/${ref}` }; }
    if (kind === 'exercise') { const e = c.index.exercises.find((x) => x.id === ref); return e ? { title: e.title, detail: c.findLesson(e.lesson)?.title ?? '', route: `exercise/${ref}` } : null; }
    const at = ref.lastIndexOf('#');
    const lesson = c.findLesson(kind === 'quiz' ? ref.slice(0, at) : ref);
    if (!lesson) return null;
    if (kind === 'lesson') return { title: lesson.title, detail: c.topic(lesson.topic)?.title ?? '', route: `lesson/${lesson.id}` };
    const question = lesson.hasQuiz ? c.quiz(lesson.id)?.[Number(ref.slice(at + 1)) - 1] : undefined;
    return question ? { title: question.question, detail: lesson.title, route: `lesson/${lesson.id}` } : null;
  }

  #titleOf(slug: string): string {
    return this.#db.get<{ title: string }>("SELECT title FROM leetcode_solves WHERE slug = ? LIMIT 1", slug)?.title ?? slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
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
    return { goal: row.goal, steps: lessons.map((l) => { const p = progress.get(l.id)!; return { id: l.id, title: l.title, done: p.passed || p.known }; }) };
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
