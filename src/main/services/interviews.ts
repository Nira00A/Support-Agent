import {
  DESIGN_STAGES, SENIORITY_LEVELS, totalOf, verdictOf, type AreaScore, type Assessment, type Gap, type Interview, type InterviewKind, type InterviewSummary, type InterviewTurn, type Round, type Seniority,
} from '../../shared/career.ts';
import { localDay, type Day } from '../../shared/dates.ts';
import type { QuestionMeta, Workflow } from '../../shared/types.ts';
import type { Activity, Clock } from './activity.ts';
import type { ContentStore } from './content.ts';
import type { Db } from './database.ts';
import type { Learning } from './learning.ts';
import type { Mistakes } from './mistakes.ts';

const MINUTES_PER_QUESTION = 7;
const RECENT_ROUNDS = 8;
const FOLLOW_UPS = 2;
const EMPTY_BOARD: Workflow = { cards: [], lines: [] };

interface Asked { id: string | null; title: string; prompt: string }
interface Row { id: number; kind: InterviewKind; round: Round | 'design'; title: string; role: string; seniority: Seniority; minutes: number; day: Day; questions: string; position: number; status: InterviewSummary['status']; company: string; board: string; result: string | null }
export interface StartInput { kind: InterviewKind; round: Round; topic: string; seniority: Seniority; minutes: number; question?: string | undefined; own?: string | undefined; company?: string | undefined }

/** Mock interviews and system design rounds: what was asked, what was said, and how it went. */
export class Interviews {
  readonly #db: Db;
  readonly #content: ContentStore;
  readonly #activity: Activity;
  readonly #learning: Learning;
  readonly #mistakes: Mistakes;
  readonly #now: Clock;
  readonly #random: () => number;
  constructor(parts: { db: Db; content: ContentStore; activity: Activity; learning: Learning; mistakes: Mistakes; now: Clock; random?: () => number }) {
    this.#db = parts.db; this.#content = parts.content; this.#activity = parts.activity; this.#learning = parts.learning; this.#mistakes = parts.mistakes; this.#now = parts.now; this.#random = parts.random ?? Math.random;
  }

  list(kind?: InterviewKind): InterviewSummary[] { return this.#db.all<Row>('SELECT * FROM interviews ORDER BY id DESC').filter((r) => !kind || r.kind === kind).map(summary); }

  get(id: number): Interview {
    const row = this.#row(id);
    const all = JSON.parse(row.questions) as Asked[];
    const turns = this.#turns(id);
    return {
      ...summary(row), questions: all.slice(0, row.position + 1).map(({ id: q, title }) => ({ id: q, title })), count: all.length, turns,
      usedSeconds: turns.reduce((n, t) => n + t.seconds, 0), result: row.result ? JSON.parse(row.result) as Assessment : null,
      waiting: row.status === 'running' && turns.at(-1)?.who === 'you',
    };
  }

  /** Picks the questions and asks the first one. Nothing is sent to an agent yet. */
  start(o: StartInput, role: string): number {
    const asked = o.kind === 'design' ? [this.#design(o, role)] : this.#pick(o, role);
    if (asked.length === 0) throw new Error('There are no questions for that choice. Pick another topic or level.');
    const topic = o.round === 'topic' ? this.#content.topic(o.topic)?.title : undefined;
    const title = o.kind === 'design' ? asked[0]!.title : topic ?? (o.round === 'behavioral' ? 'Behavioral round' : 'Technical round');
    return this.#db.tx(() => {
      const id = Number(this.#db.run('INSERT INTO interviews (kind, round, title, role, seniority, minutes, day, questions, company) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        o.kind, o.kind === 'design' ? 'design' : o.round, title, role, o.seniority, o.minutes, localDay(this.#now()), JSON.stringify(asked), o.company ?? '').lastInsertRowid);
      this.#say(id, 'interviewer', asked[0]!.prompt, 0, 0);
      return id;
    });
  }

  answer(id: number, text: string, seconds: number): void {
    const row = this.#row(id);
    if (row.status !== 'running') throw new Error('This round is over.');
    if (this.#turns(id).at(-1)?.who === 'you') throw new Error('Your last answer is still waiting for a reply.');
    this.#say(id, 'you', text, Math.min(Math.round(seconds), row.minutes * 60), row.position);
  }

  /** Everything the interviewer needs for its next words. */
  scene(id: number) {
    const row = this.#row(id);
    const all = JSON.parse(row.questions) as Asked[];
    const turns = this.#turns(id);
    const used = turns.reduce((n, t) => n + t.seconds, 0);
    const now = all[row.position]!;
    const followUps = turns.filter((t) => t.who === 'interviewer' && t.question === row.position).length - 1;
    return {
      row, all, turns, board: this.board(id), question: now, timeUp: used >= row.minutes * 60, usedSeconds: used,
      /** A design round has one question and goes on until the time is up. */
      mustMoveOn: row.kind === 'mock' && followUps >= FOLLOW_UPS, last: row.position === all.length - 1, stage: stageAt(used, row.minutes),
    };
  }

  /** The interviewer's reply. A finished question leads to the next one, or to the end of the round. */
  reply(id: number, text: string, done: boolean): void {
    const scene = this.scene(id);
    const { row, all, timeUp } = scene;
    this.#db.tx(() => {
      this.#say(id, 'interviewer', text, 0, row.position);
      const answered = row.kind === 'mock' && (done || scene.mustMoveOn);
      if (timeUp || (answered && scene.last)) { this.#db.run("UPDATE interviews SET status = 'asked' WHERE id = ?", id); return; }
      if (!answered) return;
      this.#db.run('UPDATE interviews SET position = position + 1 WHERE id = ?', id);
      this.#say(id, 'interviewer', all[row.position + 1]!.prompt, 0, row.position + 1);
    });
  }

  /** Ends a round early. What was said so far can still be scored. */
  end(id: number): void {
    if (!this.#turns(id).some((t) => t.who === 'you')) throw new Error('Answer at least once first, or delete this round.');
    this.#db.run("UPDATE interviews SET status = 'asked' WHERE id = ? AND status = 'running'", id);
  }

  finish(id: number, r: { areas: AreaScore[]; summary: string; good: string[]; gaps: Gap[]; next: string }): void {
    const row = this.#row(id);
    const total = totalOf(r.areas);
    this.#db.tx(() => {
      this.#db.run("UPDATE interviews SET status = 'done', result = ? WHERE id = ?", JSON.stringify({ ...r, total, verdict: verdictOf(total) } satisfies Assessment), id);
      this.#mistakes.addGaps('interview', id, r.gaps);
      this.#activity.record('interview-done', String(id), `${row.kind === 'design' ? 'System design' : 'Mock interview'}: ${row.title}`);
    });
  }

  remove(id: number): void { this.#db.run('DELETE FROM interviews WHERE id = ?', id); }

  board(id: number): Workflow { const { board } = this.#row(id); return board ? JSON.parse(board) as Workflow : EMPTY_BOARD; }
  saveBoard(id: number, board: Workflow): void { this.#row(id); this.#db.run('UPDATE interviews SET board = ? WHERE id = ?', JSON.stringify(board), id); }

  // ---------- Choosing questions ----------

  #pick(o: StartInput, role: string): Asked[] {
    const { questions } = this.#content.index;
    const levels = SENIORITY_LEVELS[o.seniority];
    const roleTopics = new Set(this.#content.role(role).topics);
    const spoken = questions.filter((q) => !q.coding && !['take-home', 'daily', 'design'].includes(q.kind));
    const fits = (q: QuestionMeta) => (o.round === 'behavioral' ? q.topic === 'behavioral' : o.round === 'topic' ? q.topic === o.topic : q.topic !== 'behavioral' && roleTopics.has(q.topic) && (q.roles.length === 0 || q.roles.includes(role)));
    const pool = spoken.filter(fits);
    // A small topic has too few at one level, so its other levels join in, the nearest first.
    const wanted = Math.max(2, Math.round(o.minutes / MINUTES_PER_QUESTION));
    const ratings = this.#learning.ratings();
    const recent = new Set(this.#db.all<{ questions: string }>('SELECT questions FROM interviews ORDER BY id DESC LIMIT ?', RECENT_ROUNDS).flatMap((r) => (JSON.parse(r.questions) as Asked[]).map((q) => q.id)));
    const away = (q: QuestionMeta) => Math.min(...levels.map((l) => Math.abs(l - q.level)));
    const rank = (q: QuestionMeta) => away(q) * 10 + (recent.has(q.id) ? 6 : 0) + (ratings[q.id] === 'solid' ? 3 : ratings[q.id] ? 0 : 1) + this.#random() * 2;
    const ranked = pool.map((q) => ({ q, at: rank(q) })).sort((a, b) => a.at - b.at).map(({ q }) => q);
    const chosen: QuestionMeta[] = [];
    // One topic is not asked twice while others are left.
    for (const again of [false, true]) for (const q of ranked) if (chosen.length < wanted && !chosen.includes(q) && (again || !chosen.some((c) => c.topic === q.topic))) chosen.push(q);
    return chosen.sort((a, b) => a.level - b.level).map((q) => ({ id: q.id, title: q.title.replaceAll('`', ''), prompt: this.#content.question(q.id).prompt }));
  }

  /** Problems for a design round, those for the role first. */
  designs(role: string): QuestionMeta[] {
    const fits = (q: QuestionMeta) => q.roles.length === 0 || q.roles.includes(role);
    return this.#content.index.questions.filter((q) => q.kind === 'design' && q.topic !== 'behavioral').sort((a, b) => Number(fits(b)) - Number(fits(a)) || a.level - b.level);
  }

  #design(o: StartInput, role: string): Asked {
    if (o.own?.trim()) return { id: null, title: o.own.trim().split('\n')[0]!.slice(0, 120), prompt: o.own.trim() };
    if (o.question) { const q = this.#content.question(o.question); return { id: q.id, title: q.title.replaceAll('`', ''), prompt: q.prompt }; }
    const used = new Set(this.#db.all<{ questions: string }>("SELECT questions FROM interviews WHERE kind = 'design'").flatMap((r) => (JSON.parse(r.questions) as Asked[]).map((q) => q.id)));
    const all = this.designs(role).filter((q) => SENIORITY_LEVELS[o.seniority].includes(q.level) && (q.roles.length === 0 || q.roles.includes(role)) && q.minutes >= 10);
    const fresh = all.filter((q) => !used.has(q.id));
    const from = fresh.length ? fresh : all;
    const q = from[Math.floor(this.#random() * from.length)];
    if (!q) throw new Error('There is no design problem for that level. Write your own, or choose another level.');
    return { id: q.id, title: q.title.replaceAll('`', ''), prompt: this.#content.question(q.id).prompt };
  }

  /** The model answer the interviewer grades against. */
  referenceOf(id: string | null): string {
    const q = id ? this.#content.findQuestion(id) : undefined;
    return q ? this.#content.question(q.id).answer.filter((p) => p.title !== 'Taught in').map((p) => `## ${p.title}\n${p.body}`).join('\n\n') : '';
  }

  #turns(id: number): InterviewTurn[] { return this.#db.all('SELECT who, text, seconds, question FROM interview_turns WHERE interview_id = ? ORDER BY id', id); }
  #say(id: number, who: InterviewTurn['who'], text: string, seconds: number, question: number): void { this.#db.run('INSERT INTO interview_turns (interview_id, who, text, seconds, question) VALUES (?, ?, ?, ?, ?)', id, who, text, seconds, question); }
  #row(id: number): Row {
    const row = this.#db.get<Row>('SELECT * FROM interviews WHERE id = ?', id);
    if (!row) throw new Error('That interview was deleted.');
    return row;
  }
}

function summary(row: Row): InterviewSummary {
  const result = row.result ? JSON.parse(row.result) as Assessment : null;
  const { id, kind, round, title, role, seniority, minutes, day, status } = row;
  return { id, kind, round, title, role, seniority, minutes, day, status, total: result?.total ?? null, verdict: result?.verdict ?? '' };
}

/** Which part of a design round the clock has reached. */
export function stageAt(usedSeconds: number, minutes: number): (typeof DESIGN_STAGES)[number] {
  let end = 0;
  for (const stage of DESIGN_STAGES) { end += stage.share; if (usedSeconds < end * minutes * 60 - 0.5) return stage; }
  return DESIGN_STAGES.at(-1)!;
}
