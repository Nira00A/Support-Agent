import { describe, expect, it } from 'vitest';
import { forecast, planDay, type PlanInput } from '../../src/main/services/planner.ts';
import type { Level } from '../../src/shared/types.ts';
import { content, setup } from './helpers.ts';

const many = (n: number, minutes: number, level: Level = 2) => Array.from({ length: n }, (_, i) => ({ id: `q${level}-${i}`, title: 'Q', minutes, level }));
const base: PlanInput = {
  day: '2026-12-29', interviewOn: null, minutesPerDay: 120,
  lessons: [{ id: 'l1', title: 'L1', minutes: 90 }, { id: 'l2', title: 'L2', minutes: 90 }],
  reviews: [{ id: 'r1', title: 'R1', minutes: 10 }, { id: 'r2', title: 'R2', minutes: 10 }],
  questions: many(50, 10), daily: { id: 'd', title: 'D' },
};
const sum = (items: { minutes: number }[]) => items.reduce((n, i) => n + i.minutes, 0);
const kinds = (input: PlanInput) => planDay(input).map((i) => i.kind);

describe('planning a day', () => {
  it('splits the time, puts reviews before new questions, and never goes over', () => {
    const plan = planDay(base);
    expect(plan[0]).toEqual({ kind: 'lesson', id: 'l1', title: 'L1', minutes: 65 });
    expect(kinds(base).indexOf('question')).toBeGreaterThan(kinds(base).lastIndexOf('review'));
    expect(plan.at(-1)!.kind).toBe('daily');
    for (const minutesPerDay of [5, 15, 30, 45, 60, 90, 120, 240, 600]) expect(sum(planDay({ ...base, minutesPerDay }))).toBeLessThanOrEqual(minutesPerDay);
  });

  it('gives unused time to the other side', () => {
    expect(sum(planDay({ ...base, lessons: [] }))).toBe(115);
    expect(planDay({ ...base, reviews: [], questions: [] })).toEqual([
      { kind: 'lesson', id: 'l1', title: 'L1', minutes: 90 }, { kind: 'lesson', id: 'l2', title: 'L2', minutes: 25 }, { kind: 'daily', id: 'd', title: 'D', minutes: 5 },
    ]);
    expect(planDay({ ...base, reviews: [], questions: many(1, 10) })[0]!.minutes).toBe(90);
  });

  it('still plans a day when the interview is today or has passed, or everything is done', () => {
    for (const interviewOn of ['2026-12-29', '2026-12-01']) expect(planDay({ ...base, interviewOn }).length).toBeGreaterThan(2);
    expect(planDay({ ...base, lessons: [], reviews: [], questions: [], daily: null })).toEqual([]);
  });
});

describe('LeetCode in the plan', () => {
  const open = [{ id: 'a', title: 'A', minutes: 20, difficulty: 'easy' as const }, { id: 'b', title: 'B', minutes: 35, difficulty: 'medium' as const }, { id: 'c', title: 'C', minutes: 50, difficulty: 'hard' as const }];
  const with_ = (more: Partial<PlanInput>): PlanInput => ({ ...base, leetcode: { due: [], open }, ...more });

  it('takes about 30 of every 100 minutes, reviews first, and never goes over', () => {
    expect(planDay(with_({})).filter((i) => i.kind === 'leetcode').map((i) => i.id)).toEqual(['a']);
    expect(kinds(with_({ leetcode: { due: [{ id: 'z', title: 'Z' }], open } }))).toContain('leetcode-review');
    for (const minutesPerDay of [5, 15, 30, 45, 60, 90, 120, 240, 600]) expect(sum(planDay(with_({ minutesPerDay })))).toBeLessThanOrEqual(minutesPerDay);
  });

  it('gives a problem too long for a short day every few days', () => {
    const days = Array.from({ length: 12 }, (_, i) => kinds(with_({ day: `2027-01-${String(i + 1).padStart(2, '0')}`, minutesPerDay: 60, leetcode: { due: [], open: open.slice(1) } })).includes('leetcode'));
    expect(days.filter(Boolean).length).toBeGreaterThanOrEqual(3);
    expect(days.filter(Boolean).length).toBeLessThan(12);
  });

  it('drops hard problems after level 4 and before level 3', () => {
    const questions = [...many(10, 30, 3), ...many(10, 30, 4)];
    // 500 left once level 4 is out, 535 with the easy and medium problems, 585 with the hard one.
    const f = forecast(with_({ lessons: base.lessons, questions, interviewOn: '2027-01-03' }));
    expect(f).toMatchObject({ dropped: [{ level: 4, count: 10 }], droppedLeetcode: 1, shortMinutes: 0 });
  });
});

describe('forecast', () => {
  const questions = [...many(20, 20, 2), ...many(10, 30, 3), ...many(10, 30, 4)]; // 400 + 300 + 300, plus 200 of lessons and reviews

  it('fits when there is time', () => {
    expect(forecast({ ...base, questions, interviewOn: '2027-01-30' })).toMatchObject({ overMinutes: 0, shortMinutes: 0, dropped: [] });
  });
  it('drops level 4 first, then level 3, and says what is still missing', () => {
    const eight = forecast({ ...base, questions, interviewOn: '2027-01-06' }); // 8 days of 115
    expect(eight).toMatchObject({ overMinutes: 280, dropped: [{ level: 4, count: 10 }], shortMinutes: 0 });
    const three = forecast({ ...base, questions, interviewOn: '2027-01-01' }); // 3 days of 115
    expect(three.dropped).toEqual([{ level: 4, count: 10 }, { level: 3, count: 10 }]);
    expect(three.shortMinutes).toBe(600 - 345);
  });
  it('treats a past date as no date', () => {
    expect(forecast({ ...base, questions, interviewOn: '2026-12-01' })).toMatchObject({ overMinutes: 0, dropped: [] });
  });
});

describe('today', () => {
  it('keeps the same plan all day and marks finished work', () => {
    const s = setup();
    const first = s.today.get();
    expect(sum(first.items)).toBeLessThanOrEqual(120);
    const question = first.items.find((i) => i.kind === 'question')!;
    s.learning.answerQuestion(question.id, 'solid', '');
    const later = s.today.get();
    expect(later.items.map((i) => i.id)).toEqual(first.items.map((i) => i.id));
    expect(later.items.find((i) => i.id === question.id)!.done).toBe(true);
    s.goTo('2026-12-30');
    expect(s.today.get().items.some((i) => i.id === question.id)).toBe(false);
  });

  it('carries a long lesson over, counting only the days it was ticked', () => {
    const s = setup();
    s.settings.update({ todayFollows: 'path' });
    const lesson = s.today.get().items[0]!;
    expect(lesson).toMatchObject({ kind: 'lesson', done: false });
    s.goTo('2026-12-30');
    expect(s.today.get().items[0]).toMatchObject({ id: lesson.id, minutes: lesson.minutes });
    s.today.tick(lesson.id, true);
    expect(s.today.get().items[0]!.done).toBe(true);
    s.goTo('2026-12-31');
    expect(s.today.get().items[0]).toMatchObject({ id: lesson.id, minutes: 90 - lesson.minutes });
  });

  it('keeps finished work when the plan is rebuilt, and fills only the time left', () => {
    const s = setup();
    s.settings.update({ todayFollows: 'path' });
    const before = s.today.get();
    const lesson = before.items.find((i) => i.kind === 'lesson')!;
    const question = before.items.find((i) => i.kind === 'question')!;
    s.today.tick(lesson.id, true);
    s.learning.answerQuestion(question.id, 'solid', '');
    s.today.replan();
    const after = s.today.get();
    const done = after.items.filter((i) => i.done).map((i) => i.id);
    expect(done).toEqual([lesson.id, question.id]);
    expect(sum(after.items)).toBeLessThanOrEqual(120);
    expect(new Set(after.items.map((i) => i.id)).size).toBe(after.items.length);
    // The ticked share still counts tomorrow.
    s.goTo('2026-12-30');
    const next = s.today.get().items.find((i) => i.id === lesson.id);
    expect(next?.minutes ?? 0).toBeLessThanOrEqual(content().lesson(lesson.id).minutes - lesson.minutes);
  });

  // 180 days with two safe writes each, which takes a while on a slow disk.
  it('repeats no daily question until all 180 are used', { timeout: 60_000 }, () => {
    const s = setup();
    const seen = new Set<string>();
    for (let i = 0; i < 180; i++) {
      s.clock.now = new Date(2026, 0, 1 + i, 10);
      seen.add(s.today.get().items.at(-1)!.id);
    }
    expect(seen.size).toBe(180);
    s.clock.now = new Date(2026, 0, 181, 10);
    expect(content().findQuestion(s.today.get().items.at(-1)!.id)?.kind).toBe('daily');
  });
});
