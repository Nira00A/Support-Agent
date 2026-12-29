import { addDays, type Day } from './dates.ts';

export const POINTS = {
  'lesson-completed': 3,
  'exercise-passed': 2,
  'lesson-read': 1,
  'quiz-passed': 1,
  'question-answered': 1,
  'daily-question': 1,
  'daily-log': 1,
  'application-sent': 1,
} as const;

export type EventKind = keyof typeof POINTS;

export const QUIZ_PASS = 0.8;
export const SECTION_QUESTIONS = 3;
export const REVIEW_STEPS = [1, 3, 7, 21] as const;
const SHADE_STARTS = [1, 3, 6, 10] as const;

export type Shade = 0 | 1 | 2 | 3 | 4;

export function shade(points: number): Shade {
  return SHADE_STARTS.filter((start) => points >= start).length as Shade;
}

/** Consecutive active days. An empty today does not break the streak until the day ends. */
export function streak(active: ReadonlySet<Day>, today: Day): number {
  let day = active.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (active.has(day)) {
    count++;
    day = addDays(day, -1);
  }
  return count;
}
