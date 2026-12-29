import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  AnswerPart, ContentIndex, LessonMeta, Question, QuestionMeta, QuizQuestion, Role, SearchHit, Topic,
} from '../../shared/types.ts';

export const DEV_TOPIC = 'software-development';

/** Read-only access to the bundled curriculum. */
export class ContentStore {
  readonly index: ContentIndex;
  readonly dir: string;
  readonly #quizzes: Record<string, QuizQuestion[]>;
  readonly #questionBodies: Record<string, { prompt: string; answer: AnswerPart[] }>;
  readonly #lessons: Map<string, LessonMeta>;
  readonly #questions: Map<string, QuestionMeta>;
  readonly #topics: Map<string, Topic>;

  constructor(dir: string) {
    if (!existsSync(join(dir, 'index.json'))) throw new Error('The curriculum is missing. Run "npm run content" first.');
    const load = <T>(name: string) => JSON.parse(readFileSync(join(dir, name), 'utf8')) as T;
    this.dir = dir;
    this.index = load('index.json');
    this.#quizzes = load('quizzes.json');
    this.#questionBodies = load('questions.json');
    this.#lessons = new Map(this.index.lessons.map((l) => [l.id, l]));
    this.#questions = new Map(this.index.questions.map((q) => [q.id, q]));
    this.#topics = new Map(this.index.topics.map((t) => [t.id, t]));
  }

  findLesson(id: string): LessonMeta | undefined { return this.#lessons.get(id); }

  lesson(id: string): LessonMeta {
    return this.#lessons.get(id) ?? notFound('lesson', id);
  }

  lessonBody(id: string): string {
    return readFileSync(join(this.dir, 'lessons', `${this.lesson(id).id.slice('phases/'.length).replace('/', '__')}.md`), 'utf8');
  }

  quiz(id: string): QuizQuestion[] | null { return this.#quizzes[id] ?? null; }

  sectionQuestions(lessonId: string): string[] { return this.index.sections[lessonId] ?? []; }

  findQuestion(id: string): QuestionMeta | undefined { return this.#questions.get(id); }

  question(id: string): Question {
    const meta = this.#questions.get(id) ?? notFound('question', id);
    return { ...meta, ...this.#questionBodies[id]! };
  }

  dailyQuestions(): QuestionMeta[] { return this.index.questions.filter((q) => q.kind === 'daily'); }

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
    ];
    return hits.filter((h) => h.rank > 0).sort((a, b) => b.rank - a.rank).slice(0, limit).map(({ rank: _, ...hit }) => hit);
  }
}

function notFound(kind: string, id: string): never { throw new Error(`Unknown ${kind}: ${id}`); }
