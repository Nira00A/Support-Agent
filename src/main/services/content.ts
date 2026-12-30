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
  readonly #quizzes: Record<string, QuizQuestion[]>;
  readonly #questionBodies: Record<string, { prompt: string; answer: AnswerPart[] }>;
  #extra = new Map<string, Question>();
  /** For each lesson, every question that counts towards its star. */
  #pools = new Map<string, string[]>();
  #lessonsByQuestion = new Map<string, string[]>();
  readonly #lessons: Map<string, LessonMeta>;
  #questions = new Map<string, QuestionMeta>();
  #inOrder: QuestionMeta[] | undefined;
  readonly #topics: Map<string, Topic>;

  constructor(dir: string) {
    if (!existsSync(join(dir, 'index.json'))) throw new Error('The curriculum is missing. Run "npm run content" first.');
    const load = <T>(name: string) => JSON.parse(readFileSync(join(dir, name), 'utf8')) as T;
    this.dir = dir;
    this.#bundled = load('index.json');
    this.#index = this.#bundled;
    this.leetcode = load<{ problems: LeetProblem[] }>('leetcode.json').problems;
    this.#quizzes = load('quizzes.json');
    this.#questionBodies = load('questions.json');
    this.#lessons = new Map(this.index.lessons.map((l) => [l.id, l]));
    this.#topics = new Map(this.index.topics.map((t) => [t.id, t]));
    this.setExtra([]);
  }

  get index(): ContentIndex { return this.#index; }

  /** Lays questions written by Claude over the bundled ones. */
  setExtra(extra: readonly Question[]): void {
    this.#extra = new Map(extra.map((q) => [q.id, q]));
    const metas = extra.map(({ id, origin, title, topic, kind, level, minutes, roles, tags, lessons, coding }): QuestionMeta => ({ id, origin, title, topic, kind, level, minutes, roles, tags, lessons, ...(coding ? { coding } : {}) }));
    this.#index = { ...this.#bundled, questions: [...this.#bundled.questions, ...metas] };
    this.#questions = new Map(this.#index.questions.map((q) => [q.id, q]));
    this.#inOrder = undefined;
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

  quiz(id: string): QuizQuestion[] | null { return this.#quizzes[id] ?? null; }

  /** The featured questions first, then the rest that belong to the lesson. */
  lessonQuestions(lessonId: string): string[] { return this.#pools.get(lessonId) ?? []; }
  lessonsOf(questionId: string): string[] { return this.#lessonsByQuestion.get(questionId) ?? []; }

  sectionQuestions(lessonId: string): string[] { return this.index.sections[lessonId] ?? []; }

  findQuestion(id: string): QuestionMeta | undefined { return this.#questions.get(id); }

  question(id: string): Question {
    const extra = this.#extra.get(id);
    if (extra) return { ...this.#questions.get(id)!, prompt: extra.prompt, answer: extra.answer };
    const meta = this.#questions.get(id) ?? notFound('question', id);
    return { ...meta, ...this.#questionBodies[id]! };
  }

  dailyQuestions(): QuestionMeta[] { return this.index.questions.filter((q) => q.kind === 'daily'); }

  /** Every lesson from the beginning to the end. Maths comes first, then the setup of the tools. */
  curriculum(): LessonMeta[] {
    const rank = (phase: number) => (phase === 0 ? 1.5 : phase);
    return [...this.index.lessons].sort((a, b) => rank(a.phase) - rank(b.phase));
  }

  /** Every question in the order of the curriculum: each comes once the lessons it builds on have passed. Incidents, which mix everything, come last. */
  questionsInOrder(): QuestionMeta[] {
    if (this.#inOrder) return this.#inOrder;
    const lessons = this.curriculum();
    const place = new Map(lessons.map((l, i) => [l.id, i]));
    const project = lessons.findIndex((l) => l.phase === PROJECT_PHASE);
    const topicEnd = new Map<string, number>();
    lessons.forEach((l, i) => { if (i < project) topicEnd.set(l.topic, i); });
    const at = (q: QuestionMeta) => {
      if (q.topic === 'scenarios') return Infinity;
      const all = q.lessons.map((l) => place.get(l)).filter((n) => n !== undefined);
      // Many questions also name a capstone project. They belong to the lesson that teaches the subject.
      const taught = all.filter((n) => n < project);
      return taught.length ? Math.max(...taught) : all.length ? Math.max(...all) : topicEnd.get(q.topic) ?? lessons.length;
    };
    this.#inOrder = this.index.questions.filter((q) => q.kind !== 'daily').map((q, i) => ({ q, i, at: at(q) }))
      .sort((a, b) => (a.at === b.at ? 0 : a.at - b.at) || a.q.level - b.q.level || a.i - b.i).map(({ q }) => q);
    return this.#inOrder;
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
