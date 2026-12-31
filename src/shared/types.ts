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
  /** Lessons to finish first, from the lesson's own list. */
  needs: string[];
}

export interface QuizQuestion { question: string; options: string[]; correct: number; explanation: string }

export interface RoleStage { title: string; outcome: string; lessons: string[] }

export interface Role { id: string; title: string; summary: string; topics: string[]; stages: RoleStage[] }

export interface Topic { id: string; title: string; group: string; summary: string }

export type Level = 1 | 2 | 3 | 4;

/** Who wrote a question. The interface always says so. */
export type Origin = 'curriculum' | 'cobalt' | 'claude';

export interface QuestionMeta {
  origin: Origin;
  id: string;
  title: string;
  topic: string;
  kind: string;
  level: Level;
  minutes: number;
  roles: string[];
  tags: string[];
  lessons: string[];
  /** Solved in the editor rather than in words. */
  coding?: boolean;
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

/** 1 starts from scratch, 2 is what the work needs every day, 3 is advanced. */
export type ClusterLevel = 1 | 2 | 3;
export const CLUSTER_LEVELS: Record<ClusterLevel, string> = { 1: 'From scratch', 2: 'Working knowledge', 3: 'Advanced' };
/** Lessons that belong together. A lesson is in one cluster at most. */
export interface Cluster { id: string; level: ClusterLevel; title: string; outcome: string; lessons: string[] }
/** The full path to a role, as clusters in the order to learn them. */
export interface RolePath { role: string; clusters: string[] }

export interface PlacementArea { id: string; title: string; quizzes: string[]; lessons: string[] }

export interface ContentIndex {
  commit: string;
  source: string;
  phases: Phase[];
  lessons: LessonMeta[];
  roles: Role[];
  clusters: Cluster[];
  paths: RolePath[];
  topics: Topic[];
  questions: QuestionMeta[];
  sections: Record<string, string[]>;
  /** What older releases chose where it differs, so answers given then still count. */
  earlier: Record<string, string[]>;
  exercises: ExerciseMeta[];
  placement: PlacementArea[];
}

// ---------- Progress ----------

export type Rating = 'missed' | 'shaky' | 'solid';

/** `passed` has two of its stars, which is enough to move on. Nothing is ever locked. */
export type LevelStatus = 'done' | 'passed' | 'current' | 'open' | 'known';

export interface MapLevel {
  lesson: LessonMeta;
  order: number;
  stars: { notes: boolean; quiz: boolean | null; questions: number };
  status: LevelStatus;
}

export interface MapStage { title: string; outcome: string; level?: ClusterLevel; levels: MapLevel[] }

export interface LessonProgress {
  read: boolean;
  known: boolean;
  completed: boolean;
  /** Stars earned, for reading, the quiz and the questions. */
  stars: number;
  /** Enough stars to move on to the next lesson. */
  passed: boolean;
  bestQuiz: { score: number; total: number } | null;
  answered: string[];
}

export interface QuizResult { score: number; total: number; passed: boolean; completed: boolean }

export interface ActivityDay { day: Day; points: number }
export interface ActivityEvent { kind: EventKind; ref: string; title: string; at: string; points: number }

export interface TopicStrength { topic: string; title: string; attempts: number; solid: number | null }

// ---------- Plan ----------

export type PlanItem =
  /** `core` marks a lesson at the heart of the chosen role. The others follow its path from the start. */
  | { kind: 'lesson'; id: string; title: string; minutes: number; core?: boolean }
  | { kind: 'review'; id: string; title: string; minutes: number }
  | { kind: 'question'; id: string; title: string; minutes: number }
  | { kind: 'daily'; id: string; title: string; minutes: number }
  | { kind: 'leetcode'; id: string; title: string; minutes: number }
  | { kind: 'leetcode-review'; id: string; title: string; minutes: number };

export interface Forecast {
  remainingMinutes: number;
  finishDay: Day;
  /** How far the full plan runs past the interview date. */
  overMinutes: number;
  /** What is still over after lower-priority questions were dropped. */
  shortMinutes: number;
  dropped: { level: Level; count: number }[];
  droppedLeetcode: number;
}

export interface TodayView {
  day: Day;
  daysLeft: number | null;
  streak: number;
  points: number;
  items: (PlanItem & { done: boolean })[];
  forecast: Forecast;
  /** Points so far, as a level and the way to the next. */
  level: { level: number; into: number; size: number };
  /** The path Today follows, group by group. */
  place: { title: string; done: number; total: number }[];
  deadlines: { id: string; title: string; daysLeft: number }[];
  nextSteps: { id: number; company: string; text: string; day: Day; overdue: boolean }[];
  /** Starred things whose day has come. */
  again: StackItem[];
  /** Weak points from the mistake notebook that are due, besides questions, which are in the plan. */
  weakPoints: number;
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
  /** Which resume was sent. */
  resumeId: number | null;
  updatedOn: Day;
}

export type ApplicationInput = Omit<Application, 'id' | 'updatedOn' | 'resumeId'> & { id?: number | undefined; resumeId?: number | null | undefined };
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
  /** Where each agent's program is, when it is not in one of its usual places. */
  claudePath: string;
  gptPath: string;
  geminiPath: string;
  /** Who answers in the chat, and writes problems, ideas and summaries. */
  agent: AgentId;
  /** The model chosen for each agent. Without one, the agent decides. */
  agentModel: Partial<Record<AgentId, string>>;
  /** True when the chat fills the right side of the window from top to bottom. */
  agentFull: boolean;
  foundations: string[];
  leetcodeInPlan: boolean;
  /** The roles whose paths the owner has chosen. `role` is the one Today follows, and is always among them. */
  paths: string[];
  leetcodeUser: string;
  newsOn: boolean;
  newsSummaries: boolean;
  updatesOn: boolean;
  hackathonsOn: boolean;
  hackathonIdeas: boolean;
  /** What the agent may read for the chat, beyond progress and the plan. */
  claudeNotes: boolean;
  claudeJobs: boolean;
  /** The owner's own name, headline and profile address, for the pictures they share. Cobalt never signs in to LinkedIn. */
  shareName: string;
  shareHeadline: string;
  shareLink: string;
  /** Where to look for jobs that fit a resume. */
  jobsWhere: string;
  /** The agents of which the owner has been told where the text they read goes. */
  agentsTold: AgentId[];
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

export interface SearchHit { kind: 'lesson' | 'question' | 'exercise' | 'leetcode' | 'note' | 'course'; id: string; title: string; detail: string }

// ---------- Notes ----------

/** What a note belongs to, such as `lesson/phases/11-llm-engineering/06-rag`. Empty for a note of its own. */
export type ItemKey = string;
export const ITEM_KINDS = ['lesson', 'question', 'exercise', 'leetcode', 'article', 'hackathon', 'video'] as const;

export interface NoteSummary { id: string; title: string; item: ItemKey; tags: string[]; snippet: string; updatedAt: string }
export interface Note { id: string; title: string; item: ItemKey; body: string; version: string; backlinks: { id: string; title: string }[] }
export interface NoteSaved { id: string; version: string; /** Set when another program had changed the file. That version was kept under this name. */ conflict: string | null }
export interface NoteGraph { nodes: { id: string; title: string; item: ItemKey; missing: boolean }[]; links: { source: string; target: string }[] }

// ---------- Stars, playlists, focus ----------

/** What can be starred to do it again. A quiz question is `<lesson>#<number>`. */
export const AGAIN_KINDS = ['question', 'leetcode', 'exercise', 'quiz', 'lesson'] as const;
export type AgainKind = (typeof AGAIN_KINDS)[number];
/** `due` is null for stars from before they had a day. */
export interface StackItem { kind: AgainKind; ref: string; title: string; detail: string; route: string; addedOn: Day; due: Day | null; every: number }

export interface Playlist { id: number; title: string; questions: string[] }
export interface Focus { goal: string; steps: { id: string; title: string; done: boolean }[] }

// ---------- LeetCode ----------

export type Difficulty = 'easy' | 'medium' | 'hard';
export interface LeetProblem { slug: string; title: string; difficulty: Difficulty; pattern: string; number: number; nc150?: boolean; blind75?: boolean; premium?: boolean }
export interface LeetSolve { slug: string; title: string; day: Day; byHand: boolean }
export interface SyncState { attemptedAt: string | null; succeededAt: string | null; error: string }
export interface LeetState { solved: LeetSolve[]; due: string[]; lists: { id: number; title: string; slugs: string[] }[]; user: string; hasCookie: boolean; sync: SyncState }

// ---------- Courses ----------

export interface CourseVideo { id: string; title: string; seconds: number; duration: number; watched: boolean }
export interface Course { id: number; title: string; playlist: string; startsOn: Day | null; endsOn: Day | null; videos: CourseVideo[] }

// ---------- Hackathons ----------

export interface HackathonStep { id: number; text: string; done: boolean }
/** `who` and `method` are missing on ideas made before version 2.1.14. */
export interface HackathonIdea { title: string; pitch: string; build: string; who?: string; method?: string }
export const CARD_COLORS = ['blue', 'green', 'gold', 'red', 'grey'] as const;
export interface WorkflowCard { id: string; text: string; color: (typeof CARD_COLORS)[number]; x: number; y: number; w: number; h: number }
export interface WorkflowLine { id: string; source: string; target: string; label: string }
/** The owner's own drawing under a hackathon. */
export interface Workflow { cards: WorkflowCard[]; lines: WorkflowLine[] }
export interface Hackathon {
  id: string; site: string; title: string; url: string; startsOn: Day | null; endsOn: Day; place: string; online: boolean; themes: string[]; prize: string;
  joined: boolean; own: boolean; ideas: HackathonIdea[]; steps: HackathonStep[];
}

// ---------- Calendar ----------

export type CalendarKind = 'event' | 'hackathon' | 'interview' | 'step' | 'stage' | 'course' | 'company' | 'take-home';
export interface CalendarItem { id: string; kind: CalendarKind; title: string; start: Day; end: Day; /** From 0 to 1, or null when there is nothing to measure. */ progress: number | null; color: string; route: string; movable: boolean }
export interface OwnEvent { id: number; title: string; startsOn: Day; endsOn: Day; progress: number; color: string; details: string }

// ---------- News ----------

export interface Article { id: string; day: Day; source: string; title: string; url: string; excerpt: string; summary: string; lessons: string[]; hasBody: boolean; starred: boolean }
export interface Edition { day: Day; fetchedAt: string; summary: string; articles: Article[]; failed: string[] }
export interface NewsState { days: { day: Day; count: number }[]; sync: SyncState; nextAt: string | null; running: boolean; sources: SourceState[] }
export interface SourceState extends SyncState { id: string; name: string }

// ---------- Agents ----------

export const AGENT_IDS = ['claude', 'gpt', 'gemini', 'local'] as const;
export type AgentId = (typeof AGENT_IDS)[number];
/** `program` is what runs on this PC, and `company` who receives what the agent reads. */
export const AGENTS: Record<AgentId, { name: string; choice: string; program: string; company: string }> = {
  claude: { name: 'Claude', choice: 'Claude', program: 'Claude Code', company: 'Anthropic' },
  gpt: { name: 'GPT', choice: 'GPT', program: 'Codex CLI', company: 'OpenAI' },
  gemini: { name: 'Gemini', choice: 'Gemini', program: 'Antigravity CLI', company: 'Google' },
  local: { name: 'The local model', choice: 'DeepSeek and local', program: 'Ollama', company: 'Ollama' },
};
export interface AgentModel { id: string; name: string; /** Runs on somebody else's computers, though it is listed on this PC. */ cloud?: boolean }
export type AgentStatus =
  | { state: 'ready'; plan: string; version: string; models: AgentModel[] }
  | { state: 'missing' | 'signed-out' | 'no-model' | 'error'; message: string };
export interface AgentView { status: AgentStatus; /** Can look things up on the web. */ searches: boolean; callsToday: number; usage: { percent: number; resetsAt: string | null } | null }
/** `current` is who does the work: the chosen agent, or another one while that is not connected. */
export interface AgentsView { current: AgentId | null; all: Record<AgentId, AgentView> }
/** `claude` is the name every agent's replies were first stored under. */
export interface ChatMessage { role: 'you' | 'claude'; agent: AgentId; text: string; added: string[] }
export interface ChatSummary { id: string; title: string; updatedAt: string }
/** The place on screen, so that "this lesson" means something. */
export interface ScreenPlace { screen: string; id: string }
export const PROBLEM_KINDS = ['concept', 'design', 'debug', 'tradeoff', 'estimate', 'coding'] as const;
export type ProblemKind = (typeof PROBLEM_KINDS)[number];

/** Where a newer Cobalt stands: found, being downloaded, or ready to install. */
export interface UpdateState {
  status: 'unsupported' | 'idle' | 'checking' | 'current' | 'available' | 'downloading' | 'ready' | 'error';
  current: string; version: string; percent: number; message: string; checkedAt: string | null;
}

/** Things the main process tells the interface about. */
export type AppEvent =
  | { type: 'changed'; what: 'data' | 'content' }
  | { type: 'chat'; chat: string; delta: string }
  | { type: 'chat-tool'; chat: string; text: string }
  | { type: 'update'; state: UpdateState }
  | { type: 'notice'; text: string; tone: 'info' | 'error' };
