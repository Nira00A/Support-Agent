import type { Day } from './dates.ts';
import type { EventKind } from './scoring.ts';

// ---------- Curriculum ----------

export interface Phase { number: number; title: string }

export interface LessonMeta {
  id: string;
  phase: number;
  number: number;
  title: string;
  summary: string;
  minutes: number;
  topic: string;
  hasQuiz: boolean;
  exercises: string[];
}

export interface QuizQuestion { question: string; options: string[]; correct: number; explanation: string }

export interface RoleStage { title: string; outcome: string; lessons: string[] }

export interface Role { id: string; title: string; summary: string; topics: string[]; stages: RoleStage[] }

export interface Topic { id: string; title: string; group: string; summary: string }

export type Level = 1 | 2 | 3 | 4;

export interface QuestionMeta {
  id: string;
  title: string;
  topic: string;
  kind: string;
  level: Level;
  minutes: number;
  roles: string[];
  tags: string[];
  lessons: string[];
}

export interface AnswerPart { title: string; body: string }
export interface Question extends QuestionMeta { prompt: string; answer: AnswerPart[] }

export interface ExerciseMeta {
  id: string;
  title: string;
  summary: string;
  difficulty: string;
  minutes: number;
  lesson: string;
}

export interface PlacementArea { id: string; title: string; quizzes: string[]; lessons: string[] }

export interface ContentIndex {
  commit: string;
  source: string;
  phases: Phase[];
  lessons: LessonMeta[];
  roles: Role[];
  topics: Topic[];
  questions: QuestionMeta[];
  sections: Record<string, string[]>;
  exercises: ExerciseMeta[];
  placement: PlacementArea[];
}

// ---------- Progress ----------

export type Rating = 'missed' | 'shaky' | 'solid';

export type LevelStatus = 'done' | 'current' | 'open' | 'known';

export interface MapLevel {
  lesson: LessonMeta;
  order: number;
  stars: { notes: boolean; quiz: boolean | null; questions: number };
  status: LevelStatus;
}

export interface MapStage { title: string; outcome: string; levels: MapLevel[] }

export interface LessonProgress {
  read: boolean;
  known: boolean;
  completed: boolean;
  bestQuiz: { score: number; total: number } | null;
  answered: string[];
}

export interface QuizResult { score: number; total: number; passed: boolean; completed: boolean }

export interface ActivityDay { day: Day; points: number }
export interface ActivityEvent { kind: EventKind; ref: string; title: string; at: string; points: number }

export interface TopicStrength { topic: string; title: string; attempts: number; solid: number | null }

// ---------- Plan ----------

export type PlanItem =
  | { kind: 'lesson'; id: string; title: string; minutes: number }
  | { kind: 'review'; id: string; title: string; minutes: number }
  | { kind: 'question'; id: string; title: string; minutes: number }
  | { kind: 'daily'; id: string; title: string; minutes: number };

export interface Forecast {
  remainingMinutes: number;
  finishDay: Day;
  /** How far the full plan runs past the interview date. */
  overMinutes: number;
  /** What is still over after lower-priority questions were dropped. */
  shortMinutes: number;
  dropped: { level: Level; count: number }[];
}

export interface TodayView {
  day: Day;
  daysLeft: number | null;
  streak: number;
  points: number;
  items: (PlanItem & { done: boolean })[];
  forecast: Forecast;
  nextSteps: { id: number; company: string; text: string; day: Day; overdue: boolean }[];
  log: string;
}

// ---------- Applications ----------

export const APPLICATION_STATUSES = ['saved', 'applied', 'assessment', 'interview', 'offer', 'rejected', 'withdrawn'] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export interface Platform { id: number; name: string; domain: string; home: string; search: string; count: number }

export interface Application {
  id: number;
  platformId: number;
  company: string;
  role: string;
  status: ApplicationStatus;
  appliedOn: Day | null;
  location: string;
  link: string;
  contact: string;
  nextStep: string;
  nextStepOn: Day | null;
  notes: string;
  updatedOn: Day;
}

export type ApplicationInput = Omit<Application, 'id' | 'updatedOn'> & { id?: number | undefined };
export interface ImportResult { added: number; skipped: number; failed: { line: number; reason: string }[] }

// ---------- My maps ----------

export type MapNodeKind = 'lesson' | 'topic' | 'link' | 'text';
export interface CustomNode {
  id: string;
  kind: MapNodeKind;
  ref: string;
  label: string;
  color: string;
  done: boolean;
  x: number;
  y: number;
}
export interface CustomEdge { id: string; source: string; target: string }
export interface CustomMap { id: string; title: string; nodes: CustomNode[]; edges: CustomEdge[]; updatedAt: string }
export interface CustomMapSummary { id: string; title: string; nodes: number; done: number; updatedAt: string }

// ---------- Settings and storage ----------

export interface Settings {
  onboarded: boolean;
  role: string;
  maxLevel: Level;
  interviewOn: Day | null;
  minutesPerDay: number;
  theme: 'dark' | 'light';
  editor: string;
  foundations: string[];
}

export interface Editor { name: string; path: string }

export type MoveCheck =
  | { status: 'ok'; target: string; bytes: number; files: number }
  | { status: 'existing'; target: string }
  | { status: 'refused'; target: string; reason: string };

export type StorageState =
  | { status: 'ready'; dir: string }
  | { status: 'missing'; dir: string }
  | { status: 'damaged'; dir: string; backups: string[] };

export interface SearchHit { kind: 'lesson' | 'question' | 'exercise'; id: string; title: string; detail: string }
