import { describe, expect, it } from 'vitest';
import { content, setup } from './helpers.ts';

const RAG = 'phases/11-llm-engineering/06-rag';
const NO_QUIZ = 'phases/13-tools-and-protocols/01-the-tool-interface';
const right = (id: string) => content().quiz(id)!.map((q) => q.correct);
/** The right answers with the first `n` made wrong. */
const wrong = (id: string, n: number) => content().quiz(id)!.map((q, i) => (i < n ? (q.correct + 1) % q.options.length : q.correct));

describe('activity', () => {
  it('counts the same event once a day', () => {
    const s = setup();
    expect(s.activity.record('lesson-read', 'a', 'A')).toBe(true);
    expect(s.activity.record('lesson-read', 'a', 'A')).toBe(false);
    s.goTo('2026-12-30');
    expect(s.activity.record('lesson-read', 'a', 'A')).toBe(true);
    expect(s.activity.days('2026-12-01', '2026-12-31')).toEqual([{ day: '2026-12-29', points: 1 }, { day: '2026-12-30', points: 1 }]);
  });

  it('keeps past days in place when the time zone changes', () => {
    const before = process.env['TZ'];
    try {
      process.env['TZ'] = 'Asia/Kolkata';
      const s = setup('2026-12-29T00:30:00');
      s.activity.record('lesson-read', 'late', 'Late night');
      process.env['TZ'] = 'America/Los_Angeles';
      expect(s.activity.days('2026-12-28', '2026-12-30')).toEqual([{ day: '2026-12-29', points: 1 }]);
    } finally {
      if (before === undefined) delete process.env['TZ']; else process.env['TZ'] = before;
    }
  });
});

describe('completing a level', () => {
  it('needs notes, a passed quiz and three questions, and earns each star', () => {
    const s = setup();
    const level = () => s.learning.map(s.settings.get()).flatMap((x) => x.levels).find((l) => l.lesson.id === RAG)!;
    s.learning.markRead(RAG);
    expect(level().stars).toEqual({ notes: true, quiz: false, questions: 0 });
    expect(s.learning.submitQuiz(RAG, right(RAG))).toMatchObject({ passed: true, completed: false });
    for (const id of content().sectionQuestions(RAG)) s.learning.answerQuestion(id, 'missed', '');
    expect(level()).toMatchObject({ status: 'done', stars: { notes: true, quiz: true, questions: 3 } });
    // 1 read + 1 quiz + 3 questions + 3 for completing
    expect(s.activity.days('2026-12-29', '2026-12-29')).toEqual([{ day: '2026-12-29', points: 8 }]);
  });

  it('completes in any order', () => {
    const s = setup();
    for (const id of content().sectionQuestions(RAG)) s.learning.answerQuestion(id, 'solid', '');
    s.learning.submitQuiz(RAG, right(RAG));
    expect(s.learning.markRead(RAG).completed).toBe(true);
  });

  it('passes a quiz at 80% and not below, and keeps the best score', () => {
    const s = setup();
    const total = content().quiz(RAG)!.length;
    expect(total).toBe(5);
    expect(s.learning.submitQuiz(RAG, wrong(RAG, 2))).toMatchObject({ score: 3, passed: false });
    expect(s.learning.submitQuiz(RAG, wrong(RAG, 1))).toMatchObject({ score: 4, passed: true });
    s.learning.submitQuiz(RAG, wrong(RAG, 5));
    expect(s.learning.progress(RAG).bestQuiz).toEqual({ score: 4, total: 5 });
    expect(() => s.learning.submitQuiz(RAG, [0])).toThrow(/every question/);
  });

  it('has no quiz star when the lesson has no quiz', () => {
    const s = setup();
    s.learning.markRead(NO_QUIZ);
    for (const id of content().sectionQuestions(NO_QUIZ)) s.learning.answerQuestion(id, 'shaky', '');
    expect(s.learning.progress(NO_QUIZ).completed).toBe(true);
    s.settings.update({ role: 'agentic-ai-engineer' });
    expect(s.learning.map(s.settings.get()).flatMap((x) => x.levels).find((l) => l.lesson.id === NO_QUIZ)!.stars.quiz).toBeNull();
  });

  it('moves the current level past done and known ones, and leads with foundations', () => {
    const s = setup();
    s.settings.update({ foundations: ['phases/02-ml-fundamentals/10-bias-variance', RAG] });
    const stages = s.learning.map(s.settings.get());
    expect(stages[0]!.title).toBe('Foundations');
    expect(stages[0]!.levels).toHaveLength(2);
    // RAG is also further along the path, and comes only once.
    expect(stages.flatMap((x) => x.levels).filter((l) => l.lesson.id === RAG)).toHaveLength(1);
    expect(stages[0]!.levels[0]!.status).toBe('current');
    s.learning.setKnown('phases/02-ml-fundamentals/10-bias-variance', true);
    const levels = s.learning.map(s.settings.get()).flatMap((x) => x.levels);
    expect(levels[0]!.status).toBe('known');
    expect(levels.filter((l) => l.status === 'current').map((l) => l.order)).toEqual([2]);
  });
});

describe('reviews', () => {
  const id = 'rag/' + content().index.questions.find((q) => q.topic === 'rag')!.id.split('/')[1];

  it('come back after 1, 3, 7 and 21 days, then retire', () => {
    const s = setup('2026-01-01T10:00:00');
    s.learning.answerQuestion(id, 'missed', '');
    for (const [due, before] of [['2026-01-02', '2026-01-01'], ['2026-01-05', '2026-01-04'], ['2026-01-12', '2026-01-11'], ['2026-02-02', '2026-02-01']] as const) {
      expect(s.learning.dueReviews(before)).toEqual([]);
      expect(s.learning.dueReviews(due)).toEqual([id]);
      s.goTo(due);
      s.learning.answerQuestion(id, 'solid', '');
    }
    expect(s.learning.dueReviews('2027-01-01')).toEqual([]);
  });

  it('start again after a miss, and ignore a solid answer before the due day', () => {
    const s = setup('2026-01-01T10:00:00');
    s.learning.answerQuestion(id, 'shaky', '');
    s.learning.answerQuestion(id, 'solid', '');
    expect(s.learning.dueReviews('2026-01-02')).toEqual([id]);
    s.goTo('2026-01-02');
    s.learning.answerQuestion(id, 'solid', '');
    s.goTo('2026-01-05');
    s.learning.answerQuestion(id, 'missed', '');
    expect(s.learning.dueReviews('2026-01-06')).toEqual([id]);
  });

  it('are not needed when the first answer is solid', () => {
    const s = setup();
    s.learning.answerQuestion(id, 'solid', '');
    expect(s.learning.dueReviews('2027-12-31')).toEqual([]);
  });
});

it('scores a topic only after five attempts', () => {
  const s = setup();
  const ids = content().index.questions.filter((q) => q.topic === 'rag').map((q) => q.id);
  const rag = () => s.learning.strengths(s.settings.get()).find((t) => t.topic === 'rag')!;
  for (const id of ids.slice(0, 4)) s.learning.answerQuestion(id, 'solid', '');
  expect(rag()).toMatchObject({ attempts: 4, solid: null });
  s.learning.answerQuestion(ids[4]!, 'missed', '');
  expect(rag()).toMatchObject({ attempts: 5, solid: 0.8 });
});

it('adds foundation lessons only for areas below 3 of 4', () => {
  const s = setup();
  const right = s.learning.placementQuestions().map((q) => q.question.correct);
  expect(right).toHaveLength(20);
  expect(s.learning.gradePlacement(right).foundations).toEqual([]);
  const answers = right.map((c, i) => (i === 0 || i === 4 || i === 5 ? null : c)); // software 3 of 4, maths 2 of 4
  const result = s.learning.gradePlacement(answers);
  expect(result.areas.map((a) => a.score)).toEqual([3, 2, 4, 4, 4]);
  expect(result.foundations.map((l) => l.phase)).toEqual([1, 1, 1, 1, 1]);
});
