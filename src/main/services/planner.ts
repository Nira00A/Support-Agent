import { addDays, daysBetween, type Day } from '../../shared/dates.ts';
import type { Forecast, Level, PlanItem } from '../../shared/types.ts';

export const DAILY_MINUTES = 5;
/** Shares of the day. LeetCode takes 30 of 100 from release 2; until then the rest is split in proportion. */
const LESSON_SHARE = 35 / (35 + 30);
const SMALLEST_LESSON_PART = 15;

export interface PlanInput {
  day: Day;
  interviewOn: Day | null;
  minutesPerDay: number;
  /** What is left of today, when part of it is already done. */
  minutesToday?: number;
  /** In path order, with the minutes still to do. */
  lessons: { id: string; title: string; minutes: number }[];
  /** Due today, oldest first. */
  reviews: { id: string; title: string; minutes: number }[];
  /** Not yet answered, most useful first. */
  questions: { id: string; title: string; minutes: number; level: Level }[];
  daily: { id: string; title: string } | null;
}

const total = (items: readonly { minutes: number }[]) => items.reduce((sum, i) => sum + i.minutes, 0);

/** Works out whether everything fits before the interview, dropping the hardest questions first. */
export function forecast(input: PlanInput): Forecast & { questions: PlanInput['questions'] } {
  const perDay = Math.max(1, input.minutesPerDay - (input.daily ? DAILY_MINUTES : 0));
  const needed = (questions: PlanInput['questions']) => total(input.lessons) + total(input.reviews) + total(questions);
  const daysLeft = input.interviewOn ? daysBetween(input.day, input.interviewOn) : -1;
  const capacity = daysLeft < 0 ? Infinity : Math.max(1, daysLeft) * perDay;

  let questions = input.questions;
  const overMinutes = Math.max(0, needed(questions) - capacity);
  const dropped: Forecast['dropped'] = [];
  for (const level of [4, 3] as const) {
    if (needed(questions) <= capacity) break;
    const kept = questions.filter((q) => q.level !== level);
    if (kept.length < questions.length) dropped.push({ level, count: questions.length - kept.length });
    questions = kept;
  }
  const remainingMinutes = needed(questions);
  return {
    questions, dropped, overMinutes, remainingMinutes,
    shortMinutes: Math.max(0, remainingMinutes - capacity),
    finishDay: addDays(input.day, Math.max(0, Math.ceil(remainingMinutes / perDay) - 1)),
  };
}

export function planDay(input: PlanInput): PlanItem[] {
  const items: PlanItem[] = [];
  const today = input.minutesToday ?? input.minutesPerDay;
  let left = today;
  if (input.daily && left >= DAILY_MINUTES) left -= DAILY_MINUTES;

  const { questions } = forecast(input);
  const pending: PlanItem[] = [
    ...input.reviews.map((r): PlanItem => ({ kind: 'review', id: r.id, title: r.title, minutes: r.minutes })),
    ...questions.map((q): PlanItem => ({ kind: 'question', id: q.id, title: q.title, minutes: q.minutes })),
  ];
  const lessonBudget = pending.length === 0 ? left : input.lessons.length === 0 ? 0 : Math.round(left * LESSON_SHARE);

  let forLessons = lessonBudget;
  const lessonItems: PlanItem[] = [];
  for (const lesson of input.lessons) {
    if (forLessons < Math.min(SMALLEST_LESSON_PART, lesson.minutes) || forLessons <= 0) break;
    const minutes = Math.min(lesson.minutes, forLessons);
    lessonItems.push({ kind: 'lesson', id: lesson.id, title: lesson.title, minutes });
    forLessons -= minutes;
    left -= minutes;
  }

  // Lesson time that was not used moves to questions. Reviews come first in the list.
  const chosen: PlanItem[] = [];
  for (const item of pending) {
    if (item.minutes > left) continue;
    chosen.push(item);
    left -= item.minutes;
    if (left <= 0) break;
  }

  // Question time that was not used moves back to the lesson under way.
  const last = lessonItems.at(-1);
  const full = last && input.lessons.find((l) => l.id === last.id)!.minutes;
  if (last && full && left > 0) last.minutes = Math.min(full, last.minutes + left);

  items.push(...lessonItems, ...chosen);
  if (input.daily && today >= DAILY_MINUTES) items.push({ kind: 'daily', id: input.daily.id, title: input.daily.title, minutes: DAILY_MINUTES });
  return items;
}
