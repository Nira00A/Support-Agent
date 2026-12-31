import type { Day } from '../../shared/dates.ts';
import { MOVE_ON_STARS, QUIZ_PASS, SECTION_QUESTIONS } from '../../shared/scoring.ts';
import type { Cluster, ClusterLevel, LessonProgress, MapStage, QuizResult, Rating, Settings, TopicStrength } from '../../shared/types.ts';
import type { PlacementQuestion, PlacementResult } from '../../shared/api.ts';
import type { Activity, Clock } from './activity.ts';
import { DEV_TOPIC, type ContentStore } from './content.ts';
import type { Db } from './database.ts';
import type { Mistakes } from './mistakes.ts';
import type { Reviews } from './reviews.ts';

const STRENGTH_WINDOW = 20;
const STRENGTH_MINIMUM = 5;

interface LessonRow { id: string; read_at: string | null; completed_at: string | null; known: number }

export class Learning {
  readonly #db: Db;
  readonly #content: ContentStore;
  readonly #activity: Activity;
  readonly #reviews: Reviews;
  readonly #mistakes: Mistakes;
  readonly #now: Clock;

  constructor(db: Db, content: ContentStore, activity: Activity, reviews: Reviews, mistakes: Mistakes, now: Clock) {
    this.#db = db;
    this.#content = content;
    this.#activity = activity;
    this.#reviews = reviews;
    this.#mistakes = mistakes;
    this.#now = now;
  }

  progress(lessonId: string): LessonProgress {
    return this.allProgress([lessonId]).get(lessonId)!;
  }

  /** Reads everything in three queries, because the map asks for many lessons at once. */
  allProgress(lessonIds: readonly string[]): Map<string, LessonProgress> {
    const rows = new Map(this.#db.all<LessonRow>('SELECT id, read_at, completed_at, known FROM lessons').map((r) => [r.id, r]));
    const best = new Map(this.#db.all<{ lesson_id: string; score: number; total: number }>(
      `SELECT lesson_id, score, total FROM (
         SELECT *, ROW_NUMBER() OVER (PARTITION BY lesson_id ORDER BY 1.0 * score / total DESC, id DESC) AS place FROM quiz_attempts
       ) WHERE place = 1`).map((r) => [r.lesson_id, r]));
    const answered = new Set(this.#db.all<{ question_id: string }>('SELECT DISTINCT question_id FROM answers').map((r) => r.question_id));
    return new Map(lessonIds.map((id) => {
      const row = rows.get(id);
      const quiz = best.get(id);
      const read = Boolean(row?.read_at);
      const completed = Boolean(row?.completed_at);
      const bestQuiz = quiz ? { score: quiz.score, total: quiz.total } : null;
      const done = this.#content.lessonQuestions(id).filter((q) => answered.has(q));
      const stars = Number(read) + Number(passes({ bestQuiz })) + Number(done.length >= SECTION_QUESTIONS);
      return [id, { read, known: Boolean(row?.known), completed, stars, passed: completed || stars >= MOVE_ON_STARS, bestQuiz, answered: done }];
    }));
  }

  markRead(lessonId: string): LessonProgress {
    const lesson = this.#content.lesson(lessonId);
    this.#db.tx(() => {
      this.#db.run(
        `INSERT INTO lessons (id, title, read_at) VALUES (?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET read_at = COALESCE(read_at, excluded.read_at), title = excluded.title`,
        lesson.id, lesson.title, this.#now().toISOString());
      this.#activity.record('lesson-read', lesson.id, lesson.title);
      this.#completeIfDone(lesson.id);
    });
    return this.progress(lessonId);
  }

  setKnown(lessonId: string, known: boolean): void {
    const lesson = this.#content.lesson(lessonId);
    this.#db.run('INSERT INTO lessons (id, title, known) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET known = excluded.known', lesson.id, lesson.title, known ? 1 : 0);
  }

  submitQuiz(lessonId: string, answers: readonly number[]): QuizResult {
    const lesson = this.#content.lesson(lessonId);
    const quiz = this.#content.quiz(lessonId);
    if (!quiz) throw new Error('This lesson has no quiz.');
    if (answers.length !== quiz.length) throw new Error('Answer every question first.');
    const score = quiz.filter((q, i) => q.correct === answers[i]).length;
    const passed = score / quiz.length >= QUIZ_PASS;
    return this.#db.tx(() => {
      this.#db.run('INSERT INTO quiz_attempts (lesson_id, at, score, total) VALUES (?, ?, ?, ?)', lessonId, this.#now().toISOString(), score, quiz.length);
      quiz.forEach((q, i) => {
        const ref = `${lessonId}#${i + 1}`;
        if (q.correct === answers[i]) this.#mistakes.passed('quiz', ref);
        else this.#mistakes.add('quiz', ref, { title: q.question, topic: lesson.topic, gap: `**${q.options[q.correct]!}**\n\n${q.explanation}` });
      });
      if (passed) this.#activity.record('quiz-passed', lesson.id, `Quiz: ${lesson.title}`);
      return { score, total: quiz.length, passed, completed: this.#completeIfDone(lesson.id) };
    });
  }

  answerQuestion(questionId: string, rating: Rating, text: string, kind: 'question-answered' | 'daily-question' = 'question-answered'): void {
    const question = this.#content.question(questionId);
    this.#db.tx(() => {
      this.#db.run('INSERT INTO answers (question_id, topic, at, rating, text) VALUES (?, ?, ?, ?, ?)', question.id, question.topic, this.#now().toISOString(), rating, text);
      this.#reviews.rate(question.id, rating);
      if (rating !== 'solid') this.#mistakes.add('question', question.id, { title: question.title, topic: question.topic, gap: '' });
      this.#activity.record(kind, question.id, question.title);
      for (const lessonId of this.#content.lessonsOf(question.id)) this.#completeIfDone(lessonId);
    });
  }

  lastAnswer(questionId: string): { rating: Rating; text: string; at: string } | null {
    return this.#db.get<{ rating: Rating; text: string; at: string }>('SELECT rating, text, at FROM answers WHERE question_id = ? ORDER BY id DESC LIMIT 1', questionId) ?? null;
  }

  ratings(): Record<string, Rating> {
    const rows = this.#db.all<{ question_id: string; rating: Rating }>('SELECT question_id, rating FROM answers WHERE id IN (SELECT MAX(id) FROM answers GROUP BY question_id)');
    return Object.fromEntries(rows.map((r) => [r.question_id, r.rating]));
  }

  dueReviews(day: Day): string[] {
    return this.#reviews.due(day).filter((id) => this.#content.findQuestion(id));
  }

  /** The path the owner follows, led by any foundation lessons from the placement quiz. */
  map(settings: Settings): MapStage[] {
    const foundations = settings.foundations.filter((id) => this.#content.findLesson(id));
    if (foundations.length === 0) return this.path(settings.role);
    const first = { title: 'Foundations', outcome: 'Close the gaps from your placement quiz.', lessons: foundations };
    const rest = this.#clusters(settings.role).map((c) => ({ ...c, lessons: c.lessons.filter((l) => !foundations.includes(l)) }));
    return this.#levels([first, ...rest.filter((c) => c.lessons.length > 0)]);
  }

  /** The full path to a role, from scratch to advanced. */
  path(role: string): MapStage[] { return this.#levels(this.#clusters(role)); }

  #clusters(role: string): Cluster[] {
    const { clusters, paths } = this.#content.index;
    const path = paths.find((p) => p.role === role);
    if (!path) throw new Error('There is no path for that role.');
    return path.clusters.map((id) => clusters.find((c) => c.id === id)!);
  }

  #levels(stages: readonly { title: string; outcome: string; level?: ClusterLevel; lessons: string[] }[]): MapStage[] {
    const all = this.allProgress(stages.flatMap((s) => s.lessons));
    let order = 0;
    let currentFound = false;
    return stages.map((stage) => ({
      title: stage.title,
      outcome: stage.outcome,
      ...(stage.level ? { level: stage.level } : {}),
      levels: stage.lessons.map((id) => {
        const lesson = this.#content.lesson(id);
        const p = all.get(id)!;
        const isCurrent = !p.passed && !p.known && !currentFound;
        if (isCurrent) currentFound = true;
        return {
          lesson,
          order: ++order,
          stars: { notes: p.read, quiz: lesson.hasQuiz ? passes(p) : null, questions: Math.min(p.answered.length, SECTION_QUESTIONS) },
          status: p.completed ? 'done' as const : p.known ? 'known' as const : p.passed ? 'passed' as const : isCurrent ? 'current' as const : 'open' as const,
        };
      }),
    }));
  }

  /** The first question of each placement quiz. */
  placementQuestions(): PlacementQuestion[] {
    return this.#content.index.placement.flatMap((area) => area.quizzes.map((id) => ({ area: area.title, question: this.#content.quiz(id)![0]! })));
  }

  /** An area scoring below 3 of 4 adds its foundation lessons. An unanswered question counts as wrong. */
  gradePlacement(answers: readonly (number | null)[]): PlacementResult {
    let next = 0;
    const areas = this.#content.index.placement.map((area) => ({
      area, score: area.quizzes.filter((id) => this.#content.quiz(id)![0]!.correct === answers[next++]).length,
    }));
    return {
      areas: areas.map(({ area, score }) => ({ title: area.title, score, total: area.quizzes.length })),
      foundations: areas.filter(({ area, score }) => score < area.quizzes.length * 0.75).flatMap(({ area }) => area.lessons.map((id) => this.#content.lesson(id))),
    };
  }

  strengths(settings: Settings): TopicStrength[] {
    const topics = [...this.#content.role(settings.role).topics.filter((t) => t !== 'scenarios'), DEV_TOPIC];
    return topics.map((id) => {
      const recent = this.#db.all<{ rating: Rating }>('SELECT rating FROM answers WHERE topic = ? ORDER BY id DESC LIMIT ?', id, STRENGTH_WINDOW);
      const solid = recent.filter((r) => r.rating === 'solid').length;
      return { topic: id, title: this.#content.topic(id)?.title ?? id, attempts: recent.length, solid: recent.length < STRENGTH_MINIMUM ? null : solid / recent.length };
    });
  }

  #completeIfDone(lessonId: string): boolean {
    const lesson = this.#content.lesson(lessonId);
    const p = this.progress(lessonId);
    if (p.completed) return true;
    if (!p.read || (lesson.hasQuiz && !passes(p)) || p.answered.length < SECTION_QUESTIONS) return false;
    this.#db.run('UPDATE lessons SET completed_at = ? WHERE id = ?', this.#now().toISOString(), lessonId);
    this.#activity.record('lesson-completed', lesson.id, lesson.title);
    return true;
  }
}

const passes = (p: Pick<LessonProgress, 'bestQuiz'>) => p.bestQuiz !== null && p.bestQuiz.score / p.bestQuiz.total >= QUIZ_PASS;
