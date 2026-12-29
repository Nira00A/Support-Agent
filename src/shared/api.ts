import { z } from 'zod';
import type { Day } from './dates.ts';
import {
  APPLICATION_STATUSES, type ActivityDay, type ActivityEvent, type Application, type ContentIndex, type CustomMap, type CustomMapSummary, type Editor,
  type ExerciseMeta, type ImportResult, type LessonMeta, type LessonProgress, type MapStage, type MoveCheck, type Platform, type Question, type QuizQuestion,
  type QuizResult, type Rating, type SearchHit, type Settings, type StorageState, type TodayView, type TopicStrength,
} from './types.ts';

const none = z.undefined();
const id = z.string().min(1).max(300);
const rowId = z.int().positive();
const text = (max: number) => z.string().max(max);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => !Number.isNaN(Date.parse(d)), 'Enter a valid date.');
const level = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);
const rating = z.enum(['missed', 'shaky', 'solid']);
const coordinate = z.number().finite();

const application = z.object({
  id: rowId.optional(), platformId: rowId, company: text(300), role: text(300), status: z.enum(APPLICATION_STATUSES),
  appliedOn: day.nullable(), location: text(300), link: text(4000), contact: text(1000), nextStep: text(1000), nextStepOn: day.nullable(), notes: text(50_000),
});

const customMap = z.object({
  id, title: z.string().trim().min(1).max(200), updatedAt: text(40),
  nodes: z.array(z.object({
    id: text(100), kind: z.enum(['lesson', 'topic', 'link', 'text']), ref: text(4000), label: text(2000), color: text(20), done: z.boolean(), x: coordinate, y: coordinate,
  })).max(5000),
  edges: z.array(z.object({ id: text(300), source: text(100), target: text(100) })).max(20_000),
});

/** Every call the interface can make. The main process checks each input against this list. */
export const API = {
  'app.info': none,
  'app.openLink': z.url({ protocol: /^https?$/ }).max(4000),

  'storage.state': none,
  'storage.retry': none,
  'storage.startFresh': id.optional(),
  'storage.restore': id,
  'storage.pick': none,
  'storage.move': id,
  'storage.useExisting': id,
  'storage.openFolder': none,
  'storage.backupNow': none,
  'storage.backups': none,

  'settings.get': none,
  'settings.update': z.object({
    onboarded: z.boolean(), role: id, maxLevel: level, interviewOn: day.nullable(), minutesPerDay: z.int().min(10).max(960), theme: z.enum(['dark', 'light']),
    editor: text(1000), foundations: z.array(id).max(100),
  }).partial(),

  'content.index': none,
  'content.lesson': id,
  'content.question': id,
  'content.search': text(200),

  'placement.questions': none,
  'placement.grade': z.array(z.int().min(0).max(20).nullable()).max(100),

  'progress.map': none,
  'progress.all': none,
  'progress.lesson': id,
  'progress.read': id,
  'progress.known': z.object({ id, known: z.boolean() }),
  'progress.quiz': z.object({ id, answers: z.array(z.int().min(0).max(20)).max(100) }),
  'progress.answer': z.object({ id, rating, text: text(100_000) }),
  'progress.lastAnswer': id,
  'progress.ratings': none,
  'progress.strengths': none,
  'progress.reviews': none,

  'activity.range': z.object({ from: day, to: day }),
  'activity.day': day,

  'today.get': none,
  'today.tick': z.object({ id, done: z.boolean() }),
  'today.replan': none,
  'today.writeLog': z.object({ day, text: text(200_000) }),

  'exercises.view': id,
  'exercises.open': id,
  'exercises.collect': none,
  'exercises.passed': none,
  'editors.list': none,
  'editors.pick': none,

  'maps.list': none,
  'maps.get': id,
  'maps.create': z.object({ title: z.string().trim().min(1).max(200), fromPath: z.boolean() }),
  'maps.save': customMap,
  'maps.remove': id,

  'applications.list': none,
  'applications.save': application,
  'applications.remove': rowId,
  'applications.platforms': none,
  'applications.savePlatform': z.object({ id: rowId.optional(), name: text(100), home: text(1000), search: text(2000) }),
  'applications.removePlatform': rowId,
  'applications.detect': text(4000),
  'applications.search': z.object({ role: text(200), city: text(200), platforms: z.array(rowId).max(50) }),
  'applications.import': rowId,
  'applications.export': none,
} as const satisfies Record<string, z.ZodType>;

export interface PlacementQuestion { area: string; question: QuizQuestion }
export interface PlacementResult { areas: { title: string; score: number; total: number }[]; foundations: LessonMeta[] }
export interface ExerciseView extends ExerciseMeta { passed: boolean; problem: string; hints: string; solution: string; notes: string }

export interface Results {
  'app.info': { version: string; commit: string; source: string };
  'app.openLink': void;

  'storage.state': StorageState;
  'storage.retry': StorageState;
  'storage.startFresh': StorageState;
  'storage.restore': StorageState;
  'storage.pick': MoveCheck | null;
  'storage.move': { dir: string; oldKept: boolean };
  'storage.useExisting': StorageState;
  'storage.openFolder': void;
  'storage.backupNow': string;
  'storage.backups': string[];

  'settings.get': Settings;
  'settings.update': Settings;

  'content.index': ContentIndex;
  'content.lesson': { body: string; quiz: QuizQuestion[] | null; questions: string[] };
  'content.question': Question;
  'content.search': SearchHit[];

  'placement.questions': PlacementQuestion[];
  'placement.grade': PlacementResult;

  'progress.map': MapStage[];
  'progress.all': Record<string, LessonProgress>;
  'progress.lesson': LessonProgress;
  'progress.read': LessonProgress;
  'progress.known': void;
  'progress.quiz': QuizResult;
  'progress.answer': void;
  'progress.lastAnswer': { rating: Rating; text: string; at: string } | null;
  'progress.ratings': Record<string, Rating>;
  'progress.strengths': TopicStrength[];
  'progress.reviews': string[];

  'activity.range': ActivityDay[];
  'activity.day': { events: ActivityEvent[]; log: string };

  'today.get': TodayView;
  'today.tick': void;
  'today.replan': void;
  'today.writeLog': void;

  'exercises.view': ExerciseView;
  'exercises.open': { editor: string | null; dir: string };
  'exercises.collect': string[];
  'exercises.passed': string[];
  'editors.list': Editor[];
  'editors.pick': string | null;

  'maps.list': CustomMapSummary[];
  'maps.get': CustomMap;
  'maps.create': string;
  'maps.save': void;
  'maps.remove': void;

  'applications.list': Application[];
  'applications.save': number;
  'applications.remove': void;
  'applications.platforms': Platform[];
  'applications.savePlatform': void;
  'applications.removePlatform': void;
  'applications.detect': number | null;
  'applications.search': number;
  'applications.import': ImportResult | null;
  'applications.export': string | null;
}

export type Method = keyof typeof API;
export type Input<M extends Method> = z.infer<(typeof API)[M]>;
export type Handlers = { [M in Method]: (input: Input<M>) => Results[M] | Promise<Results[M]> };
export type Reply = { ok: true; value: unknown } | { ok: false; message: string };

export interface MoveProgress { done: number; total: number }
export interface Bridge {
  call(method: string, input: unknown): Promise<Reply>;
  /** Runs before the window closes. Resolving false keeps it open, because something could not be saved. */
  onClosing(save: () => Promise<boolean>): void;
  onMoveProgress(listener: (progress: MoveProgress) => void): () => void;
}
export type { Day };
