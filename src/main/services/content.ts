import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  AnswerPart, ContentIndex, LeetProblem, LessonMeta, Question, QuestionMeta, QuizQuestion, Role, SearchHit, Topic,
} from '../../shared/types.ts';

export const DEV_TOPIC = 'software-development';
const PROJECT_PHASE = 19;

/** The bundled curriculum, with the owner's extra questions laid over it. */
export class ContentStore {
  readonly leetcode: readonly LeetProblem[];
  readonly dir: string;
  readonly #bundled: ContentIndex;
  #index: ContentIndex;
  // By far the largest files, and not needed to open the app.
  #quizzes: Record<string, QuizQuestion[]> | undefined;
  #questionBodies: Record<string, { prompt: string; answer: AnswerPart[] }> | undefined;
  #extra = new Map<string, Question>();
  /** For each lesson, every question that counts towards its star. */
  #pools = new Map<string, string[]>();
  #lessonsByQuestion = new Map<string, string[]>();
  readonly #lessons: Map<string, LessonMeta>;
  #questions = new Map<string, QuestionMeta>();
  readonly #topics: Map<string, Topic>;

  constructor(dir: string) {
    if (!existsSync(join(dir, 'index.json'))) throw new Error('The curriculum is missing. Run "npm run content" first.');
    this.dir = dir;
    this.#bundled = this.#load('index.json');
    this.#index = this.#bundled;
    this.leetcode = this.#load<{ problems: LeetProblem[] }>('leetcode.json').problems;
    this.#lessons = new Map(this.index.lessons.map((l) => [l.id, l]));
    this.#topics = new Map(this.index.topics.map((t) => [t.id, t]));
    this.setExtra([]);
  }

  #load<T>(name: string): T { return JSON.parse(readFileSync(join(this.dir, name), 'utf8')) as T; }

  get index(): ContentIndex { return this.#index; }

  /** Lays questions written by Claude over the bundled ones. */
  setExtra(extra: readonly Question[]): void {
    this.#extra = new Map(extra.map((q) => [q.id, q]));
    const metas = extra.map(({ id, origin, title, topic, kind, level, minutes, roles, tags, lessons, coding }): QuestionMeta => ({ id, origin, title, topic, kind, level, minutes, roles, tags, lessons, ...(coding ? { coding } : {}) }));
    this.#index = { ...this.#bundled, questions: [...this.#bundled.questions, ...metas] };
    this.#questions = new Map(this.#index.questions.map((q) => [q.id, q]));
    const linked = new Map<string, string[]>();
    for (const q of this.#index.questions) if (q.topic !== 'scenarios' || q.origin === 'claude') for (const l of q.lessons) linked.set(l, [...(linked.get(l) ?? []), q.id]);
    this.#pools = new Map(this.#index.lessons.map((l) => [l.id, [...new Set([...this.sectionQuestions(l.id), ...(linked.get(l.id) ?? []), ...(this.#index.earlier[l.id] ?? [])])]]));
    this.#lessonsByQuestion = new Map();
    for (const [lesson, ids] of this.#pools) for (const id of ids) this.#lessonsByQuestion.set(id, [...(this.#lessonsByQuestion.get(id) ?? []), lesson]);
  }

  findLesson(id: string): LessonMeta | undefined { return this.#lessons.get(id); }

  lesson(id: string): LessonMeta {
    return this.#lessons.get(id) ?? notFound('lesson', id);
  }

  lessonBody(id: string): string {
    return readFileSync(join(this.dir, 'lessons', `${this.lesson(id).id.slice('phases/'.length).replace('/', '__')}.md`), 'utf8');
  }

  quiz(id: string): QuizQuestion[] | null { return (this.#quizzes ??= this.#load<Record<string, QuizQuestion[]>>('quizzes.json'))[id] ?? null; }

  /** The featured questions first, then the rest that belong to the lesson. */
  lessonQuestions(lessonId: string): string[] { return this.#pools.get(lessonId) ?? []; }
  lessonsOf(questionId: string): string[] { return this.#lessonsByQuestion.get(questionId) ?? []; }

  sectionQuestions(lessonId: string): string[] { return this.index.sections[lessonId] ?? []; }

  findQuestion(id: string): QuestionMeta | undefined { return this.#questions.get(id); }

  question(id: string): Question {
    const extra = this.#extra.get(id);
    if (extra) return { ...this.#questions.get(id)!, prompt: extra.prompt, answer: extra.answer };
    const meta = this.#questions.get(id) ?? notFound('question', id);
    return { ...meta, ...(this.#questionBodies ??= this.#load<Record<string, { prompt: string; answer: AnswerPart[] }>>('questions.json'))[id]! };
  }

  dailyQuestions(): QuestionMeta[] { return this.index.questions.filter((q) => q.kind === 'daily'); }

  /**
   * A path's questions in the order of its lessons: each comes once the lessons it builds on have passed.
   * Incidents, which mix everything, come last.
   */
  questionsAlong(path: readonly string[], role: string): QuestionMeta[] {
    const place = new Map(path.map((id, i) => [id, i]));
    const project = (id: string) => this.lesson(id).phase === PROJECT_PHASE;
    const topicEnd = new Map<string, number>();
    for (const [id, i] of place) if (!project(id)) topicEnd.set(this.lesson(id).topic, i);
    const at = (q: QuestionMeta): number | null => {
      if (q.topic === 'scenarios') return q.roles.includes(role) ? Infinity : null;
      const all = q.lessons.filter((l) => place.has(l));
      // Many questions also name a capstone project. They belong to the lesson that teaches the subject.
      const taught = all.filter((l) => !project(l));
      if (all.length) return Math.max(...(taught.length ? taught : all).map((l) => place.get(l)!));
      return q.roles.includes(role) ? topicEnd.get(q.topic) ?? path.length : null;
    };
    return this.index.questions.flatMap((q, i) => { const p = q.kind === 'daily' ? null : at(q); return p === null ? [] : [{ q, i, at: p }]; })
      .sort((a, b) => (a.at === b.at ? 0 : a.at - b.at) || a.q.level - b.q.level || a.i - b.i).map(({ q }) => q);
  }

  role(id: string): Role { return this.index.roles.find((r) => r.id === id) ?? this.index.roles[0]!; }

  topic(id: string): Topic | undefined { return this.#topics.get(id); }

  search(text: string, limit = 30): SearchHit[] {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    const rank = (title: string, detail: string) => {
      const t = title.toLowerCase();
      const all = `${t} ${detail.toLowerCase()}`;
      if (!words.every((w) => all.includes(w))) return 0;
      return 1 + words.filter((w) => t.includes(w)).length * 2 + (t.startsWith(words[0]!) ? 2 : 0);
    };
    const hits: (SearchHit & { rank: number })[] = [
      ...this.index.lessons.map((l) => ({ kind: 'lesson' as const, id: l.id, title: l.title, detail: this.index.phases.find((p) => p.number === l.phase)?.title ?? '', rank: rank(l.title, l.summary) })),
      ...this.index.questions.map((q) => ({ kind: 'question' as const, id: q.id, title: q.title, detail: this.#topics.get(q.topic)?.title ?? '', rank: rank(q.title, q.tags.join(' ')) })),
      ...this.index.exercises.map((e) => ({ kind: 'exercise' as const, id: e.id, title: e.title, detail: 'Exercise', rank: rank(e.title, e.summary) })),
      ...this.leetcode.map((p) => ({ kind: 'leetcode' as const, id: p.slug, title: p.title, detail: 'LeetCode', rank: rank(p.title, `${p.pattern} ${p.number}`) })),
    ];
    return hits.filter((h) => h.rank > 0).sort((a, b) => b.rank - a.rank).slice(0, limit).map(({ rank: _, ...hit }) => hit);
  }
}

function notFound(kind: string, id: string): never { throw new Error(`Unknown ${kind}: ${id}`); }
