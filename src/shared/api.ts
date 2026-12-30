import { z } from 'zod';
import type { Day } from './dates.ts';
import {
  APPLICATION_STATUSES, type ActivityDay, type ActivityEvent, type Application, type ContentIndex, type CustomMap, type CustomMapSummary, type Editor,
  type ExerciseMeta, type ImportResult, type LessonMeta, type LessonProgress, type MapStage, type MoveCheck, type Platform, type Question, type QuizQuestion,
  type QuizResult, type Rating, type SearchHit, type Settings, type StorageState, type TodayView, type TopicStrength, PROBLEM_KINDS, ITEM_KINDS,
  type AppEvent, type Article, type CalendarItem, type ChatMessage, type ChatSummary, type AgentView, AGENT_IDS, type Course, type Edition, type Focus, type Hackathon,
  type LeetProblem, type LeetState, type NewsState, type Note, type NoteGraph, type NoteSaved, type NoteSummary, type OwnEvent, type Playlist, type SourceState, type SyncState, type UpdateState, type Workflow, CARD_COLORS,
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

const slug = z.string().regex(/^[a-z0-9-]{1,200}$/, 'That is not a LeetCode problem.');
const noteId = z.string().min(1).max(400);
const itemKey = z.string().max(400).refine((k) => k === '' || ITEM_KINDS.some((kind) => k.startsWith(`${kind}/`) && k.length > kind.length + 1) && !/[\r\n]/.test(k), 'Unknown item.');
const videoId = z.string().regex(/^[\w-]{11}$/, 'That is not a YouTube video.');
const title = (max = 200) => z.string().trim().min(1, 'Give it a name first.').max(max);
const seconds = z.number().min(0).max(1_000_000);
const starKind = z.enum(['question', 'article', 'lesson', 'hackathon']);
const colour = z.enum(['blue', 'green', 'orange', 'red', 'violet', 'grey']);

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
  'updates.state': none,
  'updates.check': none,
  'updates.download': none,
  'updates.install': none,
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
    editor: text(1000), claudePath: z.literal(''), gptPath: z.literal(''), geminiPath: z.literal(''), agent: z.enum(AGENT_IDS), agentModel: z.partialRecord(z.enum(AGENT_IDS), z.string().max(200).regex(/^([\w][\w.:/-]*)?$/)), agentFull: z.boolean(), foundations: z.array(id).max(100), leetcodeInPlan: z.boolean(), paths: z.array(id).max(50), newsOn: z.boolean(), newsSummaries: z.boolean(), updatesOn: z.boolean(),
    hackathonsOn: z.boolean(), hackathonIdeas: z.boolean(), claudeNotes: z.boolean(), claudeJobs: z.boolean(), agentsTold: z.array(z.enum(AGENT_IDS)).max(10),
  }).partial(),

  'content.index': none,
  'content.lesson': id,
  'content.question': id,
  'content.search': text(200),

  'placement.questions': none,
  'placement.grade': z.array(z.int().min(0).max(20).nullable()).max(100),

  'progress.map': none,
  'progress.path': id,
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

  'notes.list': none,
  'notes.get': noteId,
  'notes.forItem': itemKey,
  'notes.create': z.object({ title: title(300), item: itemKey, body: text(2_000_000) }),
  'notes.save': z.object({ id: noteId, body: text(2_000_000), version: text(100) }),
  'notes.rename': z.object({ id: noteId, title: title(300) }),
  'notes.remove': noteId,
  'notes.search': text(200),
  'notes.graph': none,
  'notes.resolve': text(400),
  'notes.openFolder': none,

  'stars.list': starKind,
  'stars.set': z.object({ kind: starKind, ref: id, on: z.boolean() }),
  'playlists.list': none,
  'playlists.save': z.object({ id: rowId.optional(), title: title(), questions: z.array(id).max(2000) }),
  'playlists.remove': rowId,
  'focus.get': none,
  'focus.set': title(300),
  'focus.clear': none,

  'leetcode.problems': none,
  'leetcode.state': none,
  'leetcode.mark': z.object({ slug, done: z.boolean() }),
  'leetcode.review': z.object({ slug, rating }),
  'leetcode.saveList': z.object({ id: rowId.optional(), title: title(), slugs: z.array(slug).max(2000) }),
  'leetcode.removeList': rowId,
  'leetcode.connect': z.object({ user: z.string().trim().regex(/^[A-Za-z0-9_-]{1,60}$/, 'Enter your LeetCode username, not your email address.'), cookie: text(8000) }),
  'leetcode.disconnect': none,
  'leetcode.sync': none,

  'courses.list': none,
  'courses.add': z.object({ title: text(200), links: text(50_000) }),
  'courses.addVideos': z.object({ id: rowId, links: text(50_000) }),
  'courses.rename': z.object({ id: rowId, title: title() }),
  'courses.schedule': z.object({ id: rowId, startsOn: day.nullable(), endsOn: day.nullable() }),
  'courses.remove': rowId,
  'courses.removeVideo': z.object({ id: rowId, video: videoId }),
  'courses.playlist': z.object({ id: rowId, videos: z.array(videoId).min(1).max(1000) }),
  'courses.progress': z.object({ id: rowId, video: videoId, seconds, duration: seconds }),
  'courses.watched': z.object({ id: rowId, video: videoId, on: z.boolean() }),
  'youtube.clear': none,

  'calendar.items': z.object({ from: day, to: day }),
  'calendar.events': none,
  'calendar.save': z.object({ id: rowId.optional(), title: title(), startsOn: day, endsOn: day, progress: z.int().min(0).max(100), color: colour, details: text(20_000) }),
  'calendar.remove': rowId,
  'calendar.move': z.object({ id, start: day }),

  'hackathons.list': none,
  'hackathons.state': none,
  'hackathons.add': z.object({ title: title(300), url: z.union([z.literal(''), z.url({ protocol: /^https?$/ }).max(4000)]), startsOn: day.nullable(), endsOn: day, place: text(200), prize: text(200) }),
  'hackathons.join': z.object({ id, on: z.boolean() }),
  'hackathons.steps': z.object({ id, steps: z.array(z.object({ id: rowId.optional(), text: title(300), done: z.boolean() })).max(50) }),
  'hackathons.tick': z.object({ id: rowId, done: z.boolean() }),
  'hackathons.ideas': id,
  'hackathons.workflow': id,
  'hackathons.saveWorkflow': z.object({
    id, cards: z.array(z.object({ id: text(100), text: text(10_000), color: z.enum(CARD_COLORS), x: coordinate, y: coordinate, w: z.number().min(40).max(5000), h: z.number().min(30).max(5000) })).max(2000),
    lines: z.array(z.object({ id: text(100), source: text(100), target: text(100), label: text(300) })).max(5000),
  }),
  'hackathons.refresh': none,
  'kaggle.state': none,
  'kaggle.connect': z.string().trim().min(10, 'Paste the whole token.').max(4000),
  'kaggle.disconnect': none,

  'news.state': none,
  'news.edition': day,
  'news.article': id,
  'news.search': text(200),
  'news.refresh': none,

  'agent.status': z.enum(AGENT_IDS),
  'agent.pick': z.enum(['claude', 'gpt', 'gemini']),
  'chat.list': none,
  'chat.messages': id,
  'chat.remove': id,
  'chat.send': z.object({ chat: id.optional(), text: z.string().trim().min(1).max(50_000), place: z.object({ screen: text(40), id: text(400) }) }),
  'chat.stop': none,
  'problems.write': z.object({ about: text(1000), kind: z.enum(['any', ...PROBLEM_KINDS]), level: z.union([z.literal(0), level]), count: z.int().min(1).max(10), lesson: id.optional() }),
  'problems.stop': none,
  'problems.remove': id,
} as const satisfies Record<string, z.ZodType>;

export interface PlacementQuestion { area: string; question: QuizQuestion }
export interface PlacementResult { areas: { title: string; score: number; total: number }[]; foundations: LessonMeta[] }
export interface ExerciseView extends ExerciseMeta { passed: boolean; problem: string; hints: string; solution: string; notes: string }

export interface Results {
  'app.info': { version: string; commit: string; source: string };
  'updates.state': UpdateState;
  'updates.check': UpdateState;
  'updates.download': UpdateState;
  'updates.install': void;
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
  /** `questions` are the three featured ones, and `more` the rest that belong to the lesson. */
  'content.lesson': { body: string; quiz: QuizQuestion[] | null; questions: string[]; more: string[] };
  'content.question': Question;
  'content.search': SearchHit[];

  'placement.questions': PlacementQuestion[];
  'placement.grade': PlacementResult;

  'progress.map': MapStage[];
  'progress.path': MapStage[];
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

  'notes.list': NoteSummary[];
  'notes.get': Note;
  'notes.forItem': Note | null;
  'notes.create': NoteSaved;
  'notes.save': NoteSaved;
  'notes.rename': string;
  'notes.remove': void;
  'notes.search': NoteSummary[];
  'notes.graph': NoteGraph;
  'notes.resolve': string | null;
  'notes.openFolder': void;

  'stars.list': string[];
  'stars.set': void;
  'playlists.list': Playlist[];
  'playlists.save': number;
  'playlists.remove': void;
  'focus.get': Focus | null;
  'focus.set': Focus;
  'focus.clear': void;

  'leetcode.problems': LeetProblem[];
  'leetcode.state': LeetState;
  'leetcode.mark': void;
  'leetcode.review': void;
  'leetcode.saveList': number;
  'leetcode.removeList': void;
  'leetcode.connect': LeetState;
  'leetcode.disconnect': void;
  'leetcode.sync': LeetState;

  'courses.list': Course[];
  'courses.add': number;
  'courses.addVideos': void;
  'courses.rename': void;
  'courses.schedule': void;
  'courses.remove': void;
  'courses.removeVideo': void;
  'courses.playlist': void;
  'courses.progress': void;
  'courses.watched': void;
  'youtube.clear': void;

  'calendar.items': CalendarItem[];
  'calendar.events': OwnEvent[];
  'calendar.save': number;
  'calendar.remove': void;
  'calendar.move': void;

  'hackathons.list': Hackathon[];
  'hackathons.state': { sources: SourceState[]; sync: SyncState };
  'hackathons.add': string;
  'hackathons.join': void;
  'hackathons.steps': void;
  'hackathons.tick': void;
  'hackathons.ideas': void;
  'hackathons.workflow': Workflow;
  'hackathons.saveWorkflow': void;
  'hackathons.refresh': void;
  'kaggle.state': { connected: boolean; sync: SyncState };
  'kaggle.connect': void;
  'kaggle.disconnect': void;

  'news.state': NewsState;
  'news.edition': Edition | null;
  'news.article': Article & { body: string };
  'news.search': Article[];
  'news.refresh': void;

  'agent.status': AgentView;
  'agent.pick': void;
  'chat.list': ChatSummary[];
  'chat.messages': ChatMessage[];
  'chat.remove': void;
  'chat.send': { chat: string; message: ChatMessage };
  'chat.stop': void;
  'problems.write': { added: string[]; refused: number };
  'problems.stop': void;
  'problems.remove': void;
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
  /** Things that happen in the main process, such as an agent's words arriving. Returns a way to stop listening. */
  onEvent(listener: (event: AppEvent) => void): () => void;
  onMoveProgress(listener: (progress: MoveProgress) => void): () => void;
}
export type { Day };
