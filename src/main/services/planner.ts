import { addDays, daysBetween, type Day } from '../../shared/dates.ts';
import type { Difficulty, Forecast, Level, PlanItem } from '../../shared/types.ts';

export const DAILY_MINUTES = 5;
/** Parts of the day after the daily question. Without LeetCode, the other two share its time in proportion. */
const SHARES = { lessons: 35, leetcode: 30, questions: 30 };
export const lessonShare = (leetcode: boolean) => SHARES.lessons / (SHARES.lessons + SHARES.questions + (leetcode ? SHARES.leetcode : 0));
const LEETCODE_REVIEW_MINUTES = 15;
const SMALLEST_LESSON_PART = 15;

export interface PlanInput {
  day: Day;
  interviewOn: Day | null;
  minutesPerDay: number;
  /** Questions come strictly one after the other, and none is left out to save time. */
  inOrder?: boolean;
  /** What is left of today, when part of it is already done. */
  minutesToday?: number;
  /** In path order, with the minutes still to do. */
  lessons: { id: string; title: string; minutes: number }[];
  /** Which of the lessons are the core of the chosen role. They get half of the lesson time, so the role shows from the first day. */
  core?: ReadonlySet<string>;
  /** Due today, oldest first. */
  reviews: { id: string; title: string; minutes: number }[];
  /** Not yet answered, most useful first. */
  questions: { id: string; title: string; minutes: number; level: Level }[];
  /** Left out when the owner keeps LeetCode out of the plan. */
  leetcode?: { due: { id: string; title: string }[]; open: { id: string; title: string; minutes: number; difficulty: Difficulty }[] } | undefined;
  daily: { id: string; title: string } | null;
}

const total = (items: readonly { minutes: number }[]) => items.reduce((sum, i) => sum + i.minutes, 0);

/** Works out whether everything fits before the interview, dropping the hardest questions first. */
export function forecast(input: PlanInput): Forecast & { questions: PlanInput['questions']; leetcode: NonNullable<PlanInput['leetcode']>['open'] } {
  const perDay = Math.max(1, input.minutesPerDay - (input.daily ? DAILY_MINUTES : 0));
  let leetcode = input.leetcode?.open ?? [];
  const needed = (questions: PlanInput['questions']) => total(input.lessons) + total(input.reviews) + total(questions) + total(leetcode) + (input.leetcode?.due.length ?? 0) * LEETCODE_REVIEW_MINUTES;
  const daysLeft = input.interviewOn ? daysBetween(input.day, input.interviewOn) : -1;
  const capacity = daysLeft < 0 ? Infinity : Math.max(1, daysLeft) * perDay;

  let questions = input.questions;
  const overMinutes = Math.max(0, needed(questions) - capacity);
  const dropped: Forecast['dropped'] = [];
  for (const level of input.inOrder ? [] : [4, 3] as const) {
    if (needed(questions) <= capacity) break;
    const kept = questions.filter((q) => q.level !== level);
    if (kept.length < questions.length) dropped.push({ level, count: questions.length - kept.length });
    questions = kept;
    if (level === 4 && needed(questions) > capacity) leetcode = leetcode.filter((p) => p.difficulty !== 'hard');
  }
  const remainingMinutes = needed(questions);
  return {
    questions, leetcode, dropped, droppedLeetcode: (input.leetcode?.open.length ?? 0) - leetcode.length, overMinutes, remainingMinutes,
    shortMinutes: Math.max(0, remainingMinutes - capacity),
    finishDay: addDays(input.day, Math.max(0, Math.ceil(remainingMinutes / perDay) - 1)),
  };
}

export function planDay(input: PlanInput): PlanItem[] {
  const items: PlanItem[] = [];
  const today = input.minutesToday ?? input.minutesPerDay;
  let left = today;
  if (input.daily && left >= DAILY_MINUTES) left -= DAILY_MINUTES;

  const { questions, leetcode } = forecast(input);
  const problems = input.leetcode ? pickProblems(input, leetcode, left) : [];
  left -= total(problems);
  const pending: PlanItem[] = [
    ...input.reviews.map((r): PlanItem => ({ kind: 'review', id: r.id, title: r.title, minutes: r.minutes })),
    ...questions.map((q): PlanItem => ({ kind: 'question', id: q.id, title: q.title, minutes: q.minutes })),
  ];
  const lessonBudget = pending.length === 0 ? left : input.lessons.length === 0 ? 0 : Math.round(left * lessonShare(false));

  let forLessons = lessonBudget;
  const lessonItems: PlanItem[] = [];
  const core = input.lessons.filter((l) => input.core?.has(l.id));
  let tracks = [core, input.lessons.filter((l) => !input.core?.has(l.id))].filter((t) => t.length > 0);
  // A short day has room for only one of the two, so they take turns.
  if (tracks.length === 2 && lessonBudget < 2 * SMALLEST_LESSON_PART) tracks = [tracks[daysBetween('2026-01-01', input.day) % 2 === 0 ? 0 : 1]!];
  tracks.forEach((lessons, i) => {
    let share = Math.round(forLessons / (tracks.length - i));
    for (const lesson of lessons) {
      if (share < Math.min(SMALLEST_LESSON_PART, lesson.minutes) || share <= 0) break;
      const minutes = Math.min(lesson.minutes, share);
      lessonItems.push({ kind: 'lesson', id: lesson.id, title: lesson.title, minutes, ...(lessons === core ? { core: true } : {}) });
      share -= minutes;
      forLessons -= minutes;
      left -= minutes;
    }
  });

  // Lesson time that was not used moves to questions. Reviews come first in the list.
  const chosen: PlanItem[] = [];
  for (const item of pending) {
    if (item.minutes > left) {
      if (!input.inOrder || item.kind === 'review') continue;
      // The next question in line is never skipped. One too long for today is started today.
      if (left >= DAILY_MINUTES && !chosen.some((c) => c.kind === 'question')) { chosen.push({ ...item, minutes: left }); left = 0; }
      break;
    }
    chosen.push(item);
    left -= item.minutes;
    if (left <= 0) break;
  }

  // Question time that was not used moves back to the lesson under way.
  const last = lessonItems.at(-1);
  const full = last && input.lessons.find((l) => l.id === last.id)!.minutes;
  if (last && full && left > 0) last.minutes = Math.min(full, last.minutes + left);

  items.push(...lessonItems, ...problems, ...chosen);
  if (input.daily && today >= DAILY_MINUTES) items.push({ kind: 'daily', id: input.daily.id, title: input.daily.title, minutes: DAILY_MINUTES });
  return items;
}

/** Due problems first, then new ones. One too long for its share comes only on every second or third day. */
function pickProblems(input: PlanInput, open: { id: string; title: string; minutes: number }[], left: number): PlanItem[] {
  const alone = input.lessons.length === 0 && input.reviews.length === 0 && input.questions.length === 0;
  const share = alone ? left : Math.round(left * SHARES.leetcode / (SHARES.lessons + SHARES.leetcode + SHARES.questions));
  const due = input.leetcode!.due.map((p): PlanItem => ({ kind: 'leetcode-review', id: p.id, title: p.title, minutes: LEETCODE_REVIEW_MINUTES }));
  const chosen: PlanItem[] = [];
  let budget = share;
  for (const item of [...due, ...open.map((p): PlanItem => ({ kind: 'leetcode', id: p.id, title: p.title, minutes: p.minutes }))]) {
    if (item.minutes <= budget) { chosen.push(item); budget -= item.minutes; continue; }
    const every = Math.ceil(item.minutes / Math.max(1, share));
    if (chosen.length === 0 && item.minutes <= left && daysBetween('2026-01-01', input.day) % every === 0) chosen.push(item);
    break;
  }
  return chosen;
}
