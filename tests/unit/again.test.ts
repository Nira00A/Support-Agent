import { describe, expect, test } from 'vitest';
import { content, setup } from './helpers.ts';

const RAG = 'phases/11-llm-engineering/06-rag';

describe('things to do again', () => {
  test('one stack holds every kind, and each comes back after the days that were chosen', () => {
    const s = setup('2026-12-29T10:00:00');
    const question = content().index.questions[0]!;
    const exercise = content().index.exercises[0]!;
    s.collections.star('question', question.id, true);
    s.collections.star('leetcode', 'two-sum', true, 2);
    s.collections.star('exercise', exercise.id, true, 7);
    s.collections.star('quiz', `${RAG}#2`, true);
    s.collections.star('lesson', RAG, true);
    s.collections.star('article', 'x.com/1', true);
    const days = s.collections.stack().map((i) => i.due);
    expect(days).toEqual(days.toSorted());
    expect(Object.fromEntries(s.collections.stack().map((i) => [i.kind, i.due]))).toEqual({ leetcode: '2026-12-31', question: '2027-01-01', quiz: '2027-01-01', lesson: '2027-01-01', exercise: '2027-01-05' });
    const byKind = Object.fromEntries(s.collections.stack().map((i) => [i.kind, i]));
    expect(byKind['quiz']).toMatchObject({ title: content().quiz(RAG)![1]!.question, route: `lesson/${RAG}` });
    expect(byKind['leetcode']).toMatchObject({ title: 'Two Sum', route: 'leetcode/two-sum' });
    expect(byKind['exercise']).toMatchObject({ title: exercise.title });

    s.goTo('2026-12-31');
    expect(s.today.get().again.map((i) => i.kind)).toEqual(['leetcode']);
    s.goTo('2027-01-01');
    expect(s.today.get().again.map((i) => i.kind).toSorted()).toEqual(['leetcode', 'lesson', 'question', 'quiz']);
    s.collections.star('leetcode', 'two-sum', true, 3);
    s.collections.star('question', question.id, false);
    expect(s.today.get().again.map((i) => i.kind).toSorted()).toEqual(['lesson', 'quiz']);
  });

  test('a star from before has no day, and something that is gone is left out', () => {
    const s = setup();
    s.db.run("INSERT INTO stars (kind, ref, at) VALUES ('lesson', ?, '2026-12-01T10:00:00Z'), ('question', 'not/there', '2026-12-01T10:00:00Z')", RAG);
    expect(s.collections.stack()).toMatchObject([{ kind: 'lesson', due: null }]);
    expect(s.today.get().again).toEqual([]);
    expect(() => s.collections.star('question', 'not/there', true)).toThrow(/not in Cobalt/);
  });
});

describe('two stars', () => {
  test('move the pointer to the next lesson, lock nothing and leave the third star to earn', () => {
    const s = setup();
    const levels = () => s.learning.map(s.settings.get()).flatMap((x) => x.levels);
    const at = levels().findIndex((l) => l.status === 'current' && content().findLesson(l.lesson.id)!.hasQuiz);
    expect(at).toBe(0);
    const [first, second] = levels();
    s.learning.markRead(first!.lesson.id);
    expect(levels()[0]!.status).toBe('current');
    s.learning.submitQuiz(first!.lesson.id, content().quiz(first!.lesson.id)!.map((q) => q.correct));
    expect(levels()[0]!.status).toBe('passed');
    expect(levels()[1]).toMatchObject({ status: 'current', lesson: { id: second!.lesson.id } });
    expect(s.learning.progress(first!.lesson.id)).toMatchObject({ stars: 2, passed: true, completed: false });
    // A lesson further on can be worked on at any time, and the pointer still waits at the first open one.
    s.learning.markRead(levels()[5]!.lesson.id);
    expect(levels()[1]!.status).toBe('current');
    for (const q of content().lessonQuestions(first!.lesson.id).slice(0, 3)) s.learning.answerQuestion(q, 'solid', '');
    expect(levels()[0]!.status).toBe('done');
  });
});
