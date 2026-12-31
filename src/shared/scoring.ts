import { addDays, type Day } from './dates.ts';
import type { LevelStatus } from './types.ts';

export const POINTS = {
  'lesson-completed': 3,
  'exercise-passed': 2,
  'lesson-read': 1,
  'quiz-passed': 1,
  'question-answered': 1,
  'daily-question': 1,
  'daily-log': 1,
  'application-sent': 1,
  'note-written': 1,
  'leetcode-solved': 2,
  'leetcode-reviewed': 1,
  'video-watched': 1,
  'hackathon-step': 1,
  'interview-done': 3,
  'take-home-done': 4,
  'milestone-done': 3,
  'mistake-fixed': 1,
  'post-shared': 1,
} as const;

export type EventKind = keyof typeof POINTS;

export const QUIZ_PASS = 0.8;
export const SECTION_QUESTIONS = 3;
/** Two of the three stars of a lesson are enough for the roadmap to point at the next one. */
export const MOVE_ON_STARS = 2;
/** Days until a starred problem comes back, unless another number is chosen. */
export const AGAIN_DAYS = 3;
export const AGAIN_CHOICES = [2, 3, 7] as const;
/** The lesson is behind you: finished, known already, or passed with two stars. */
export const isBehind = ({ status }: { status: LevelStatus }): boolean => status === 'done' || status === 'passed' || status === 'known';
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

/** Points needed to reach a level: 0, 20, 60, 120, 200 and so on. */
export const startOf = (level: number) => 10 * level * (level - 1);

export function levelOf(points: number): { level: number; into: number; size: number } {
  let level = 1;
  while (startOf(level + 1) <= points) level++;
  return { level, into: points - startOf(level), size: startOf(level + 1) - startOf(level) };
}
