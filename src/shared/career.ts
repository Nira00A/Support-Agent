import type { Day } from './dates.ts';
import type { AgentId, QuestionMeta } from './types.ts';

// ---------- Interviews ----------

export const SENIORITIES = ['junior', 'mid', 'senior'] as const;
export type Seniority = (typeof SENIORITIES)[number];
export const SENIORITY_NAMES: Record<Seniority, string> = { junior: 'Junior', mid: 'Mid-level', senior: 'Senior' };
/** Which question levels are fair at each step of a career. */
export const SENIORITY_LEVELS: Record<Seniority, readonly QuestionMeta['level'][]> = { junior: [1, 2], mid: [2, 3], senior: [3, 4] };

export type InterviewKind = 'mock' | 'design';
export const ROUNDS = ['technical', 'topic', 'behavioral'] as const;
export type Round = (typeof ROUNDS)[number];
export const MOCK_MINUTES = [15, 30, 45] as const;
export const DESIGN_MINUTES = [30, 45, 60] as const;

/** The parts of a design round, with the share of the time each one gets. */
export const DESIGN_STAGES = [
  { id: 'requirements', title: 'Requirements', share: 0.12, ask: 'Who uses it, what must it do, and what can it leave out?' },
  { id: 'numbers', title: 'Numbers', share: 0.12, ask: 'Traffic, data size, latency and cost, worked out in round figures.' },
  { id: 'outline', title: 'Outline', share: 0.24, ask: 'The main parts and how a request travels through them.' },
  { id: 'deep-dive', title: 'Deep dive', share: 0.28, ask: 'The hardest part in detail, with the options you turned down.' },
  { id: 'failure', title: 'Failure and evaluation', share: 0.16, ask: 'How it breaks, how you notice, and how you know that it works.' },
  { id: 'wrap-up', title: 'Wrap-up', share: 0.08, ask: 'What you would build first, and what you would change with more time.' },
] as const;

export const AREAS = {
  technical: ['Correctness', 'Depth', 'Trade-offs', 'Communication'],
  topic: ['Correctness', 'Depth', 'Trade-offs', 'Communication'],
  behavioral: ['Structure', 'Evidence', 'Ownership', 'Communication'],
  design: ['Requirements', 'Numbers', 'Architecture', 'Deep dive', 'Failure and evaluation', 'Communication'],
  'take-home': ['Does what was asked', 'Correctness', 'Tests and evaluation', 'Code quality', 'Explanation'],
} as const satisfies Record<string, readonly string[]>;

export interface AreaScore { area: string; score: number; why: string }
export interface Gap { title: string; detail: string; topic: string }
/** The grades come from the agent. `total` and `verdict` are worked out from them here. */
export interface Assessment { total: number; verdict: string; areas: AreaScore[]; summary: string; good: string[]; gaps: Gap[]; next: string; /** What a reviewer would ask about it. Take-homes only. */ questions?: string[] }

export interface InterviewTurn { who: 'interviewer' | 'you'; text: string; seconds: number; question: number }
export interface InterviewSummary {
  id: number; kind: InterviewKind; round: Round | 'design'; title: string; role: string; seniority: Seniority; minutes: number; day: Day;
  /** `asked` is over and waits for its score. */
  status: 'running' | 'asked' | 'done'; total: number | null; verdict: string;
}
export interface Interview extends InterviewSummary {
  /** The questions asked so far. Later ones stay hidden until they come up. */
  questions: { id: string | null; title: string }[];
  count: number; usedSeconds: number; turns: InterviewTurn[]; result: Assessment | null;
  /** Your last answer has no reply yet, because the agent was stopped or failed. */
  waiting: boolean;
}

/** 1 is worth nothing and 5 is worth everything, so an average round is 50. */
export const totalOf = (areas: readonly { score: number }[]) => (areas.length ? Math.round((areas.reduce((n, a) => n + (a.score - 1) / 4, 0) / areas.length) * 100) : 0);
export const verdictOf = (total: number) => (total >= 80 ? 'Strong yes' : total >= 65 ? 'Yes' : total >= 45 ? 'Nearly there' : 'Not yet');

// ---------- Readiness ----------

export interface ReadinessPart { id: string; title: string; /** Out of 100 for the whole bar. */ weight: number; value: number; detail: string; next: { text: string; route: string } | null }
export interface Readiness { role: string; seniority: Seniority; score: number; parts: ReadinessPart[]; /** Too little has been done here for the number to mean much. */ thin: boolean }

// ---------- Mistakes ----------

export type MistakeSource = 'question' | 'quiz' | 'interview' | 'take-home' | 'own';
export interface Mistake { id: number; source: MistakeSource; title: string; topic: string; gap: string; note: string; addedOn: Day; due: Day | null; step: number; fixed: boolean; route: string }

// ---------- Take-homes ----------

export interface TakeHomeSummary { id: number; title: string; question: string | null; minutes: number; seniority: Seniority; status: 'running' | 'handed-in' | 'done'; startedAt: string; endsAt: string; handedAt: string | null; total: number | null; verdict: string }
export interface TakeHome extends TakeHomeSummary { brief: string; dir: string; files: { path: string; bytes: number }[]; /** Shown once the work is handed in. */ answer: string | null; result: Assessment | null }

// ---------- Projects ----------

export interface Milestone { id: string; title: string; what: string; done: string; hours: number; lessons: string[] }
export interface ProjectPlan { role: string; title: string; pitch: string; proves: string[]; resume: string; lessons: string[]; milestones: Milestone[] }
export interface Project extends ProjectPlan { startedOn: Day | null; link: string; ticks: Record<string, { on: Day; proof: string }> }

// ---------- Revision sheets ----------

export interface Sheet {
  lesson: string; title: string; by: 'lesson' | AgentId; idea: string; points: string[]; terms: { term: string; meaning: string }[]; traps: string[];
  /** A formula or a few lines of code, as Markdown. */
  example: string; recall: { question: string; answer: string }[];
}

// ---------- Company plans ----------

export interface CompanyTask { text: string; kind: 'lesson' | 'question' | 'mock' | 'design' | 'other'; ref: string }
export interface CompanyPlanBody {
  summary: string;
  rounds: { title: string; why: string; prepare: string; /** In the job description, rather than usual for such a role. */ stated: boolean }[];
  topics: { topic: string; why: string }[];
  days: { title: string; tasks: CompanyTask[] }[];
  ask: string[];
}
export interface CompanyPlan extends CompanyPlanBody { id: number; company: string; role: string; seniority: Seniority; interviewOn: Day | null; startsOn: Day; posting: string; done: string[] }

// ---------- Resumes ----------

export interface Resume { id: number; name: string; text: string; addedOn: Day; applications: number }
export interface Requirement { need: string; must: boolean; met: 'yes' | 'partly' | 'no'; proof: string; topic: string }
export interface ResumeMatch { id: number; resumeId: number; resume: string; title: string; day: Day; score: number; summary: string; requirements: Requirement[]; rewrites: { before: string; after: string; why: string }[] }

const MET = { yes: 1, partly: 0.5, no: 0 } as const;
/** What the job insists on counts twice as much as what it would like. */
export function matchScore(requirements: readonly Pick<Requirement, 'must' | 'met'>[]): number {
  const weight = (r: { must: boolean }) => (r.must ? 2 : 1);
  const all = requirements.reduce((n, r) => n + weight(r), 0);
  return all ? Math.round((requirements.reduce((n, r) => n + weight(r) * MET[r.met], 0) / all) * 100) : 0;
}

// ---------- Application statistics ----------

export interface ReplyRow { id: number; name: string; sent: number; replied: number; interviews: number; offers: number }
export interface ApplicationStats {
  sent: number; replied: number; interviews: number; offers: number; rejected: number; waiting: number;
  /** Half of the replies came within this many days. */
  daysToReply: number | null;
  sites: ReplyRow[]; resumes: ReplyRow[]; weeks: { start: Day; sent: number }[];
}

// ---------- Posts for LinkedIn ----------

export const CARD_LAYOUTS = ['points', 'steps', 'compare', 'code', 'number', 'quote'] as const;
export type CardLayout = (typeof CARD_LAYOUTS)[number];
export const CARD_PALETTES = ['night', 'paper', 'cobalt', 'mint', 'sunset'] as const;
export type CardPalette = (typeof CARD_PALETTES)[number];
/** The words on a picture. Parts a layout does not use stay empty. */
export interface PostCard {
  layout: CardLayout; palette: CardPalette; title: string; items: string[];
  leftTitle: string; rightTitle: string; others: string[]; code: string; big: string; note: string;
}
export type PostPicture = { type: 'card'; card: PostCard } | { type: 'drawing'; svg: string };
export interface Post { id: number; day: Day; text: string; wishes: string; picture: PostPicture | null; shots: string[]; sharedOn: Day | null }
export const POST_LENGTH = 3000;
export const MAX_SHOTS = 9;
export const EMPTY_CARD: PostCard = { layout: 'points', palette: 'night', title: '', items: [], leftTitle: '', rightTitle: '', others: [], code: '', big: '', note: '' };
