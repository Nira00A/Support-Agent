import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, isAbsolute, join } from 'node:path';
import { z, type ZodType } from 'zod';
import type { AgentId, AgentStatus } from '../../shared/types.ts';

const LIMIT_MINUTES = 5;
export const SEARCH_TIME = 10 * 60_000;
const CHECK_TIME = 15_000;
const FOLDER = 'cobalt-agent-';

export class AgentError extends Error {}
export interface Usage { percent: number; resetsAt: string | null }
export interface AskOptions { prompt: string; system: string; cwd: string; dirs: readonly string[]; signal: AbortSignal; onText: (delta: string) => void; onTool: (text: string) => void }

/** Somebody who answers: a program signed in with the owner's own plan, or a model on this PC. */
export interface Agent {
  readonly id: AgentId;
  readonly name: string;
  /** How many characters about the app fit in one message. Null when the agent reads the app's folder by itself. */
  readonly room: number | null;
  usage: Usage | null;
  status(): Promise<AgentStatus>;
  /** A reply shown as it is written. */
  ask(o: AskOptions): Promise<string>;
  /** One reply in a fixed shape, without any tools. Used on text from the internet. */
  structured<T>(kind: string, prompt: string, schema: ZodType<T>, signal: AbortSignal): Promise<T>;
  /** Like `structured`, but it may search the web, and nothing else. `seen` holds the results it was shown, where they are known. */
  search?<T>(kind: string, prompt: string, schema: ZodType<T>, signal: AbortSignal): Promise<{ value: T; seen: string }>;
  stop(): void;
}

export type CallLog = (kind: string, ok: boolean) => void;
export interface AgentParts { log: CallLog; model?: () => string }

/** One call at a time, so a plan's limit is never hit by several at once. */
export class Queue {
  readonly #log: CallLog;
  #turn: Promise<unknown> = Promise.resolve();
  constructor(log: CallLog) { this.#log = log; }

  run<T>(kind: string, signal: AbortSignal, work: () => Promise<T>): Promise<T> {
    const next = this.#turn.then(async () => {
      if (signal.aborted) throw new AgentError('Stopped.');
      try {
        const value = await work();
        this.#log(kind, true);
        return value;
      } catch (error) {
        if (!signal.aborted) this.#log(kind, false);
        throw signal.aborted ? new AgentError('Stopped.') : error;
      }
    });
    this.#turn = next.catch(() => {});
    return next;
  }
}

export interface RunOptions { input?: string; cwd?: string; timeout?: number; signal?: AbortSignal | undefined; onLine?: (line: string) => void }
export interface CliParts extends AgentParts { chosen: () => string; env?: NodeJS.ProcessEnv }

/** An agent that is a program on this PC. It is started without a shell, and never sees a key that would be charged. */
export abstract class CliAgent {
  abstract readonly name: string;
  protected abstract readonly program: string;
  protected abstract find(env: NodeJS.ProcessEnv): string | null;
  protected abstract clean(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv;
  protected readonly parts: CliParts;
  readonly #queue: Queue;
  readonly #running = new Set<ChildProcessWithoutNullStreams>();
  usage: Usage | null = null;

  constructor(parts: CliParts) { this.parts = parts; this.#queue = new Queue(parts.log); }

  path(): string | null { return this.parts.chosen() || this.find(this.parts.env ?? process.env); }
  stop(): void { for (const child of this.#running) child.kill(); }
  protected model(): string { return this.parts.model?.() ?? ''; }

  protected queued<T>(kind: string, signal: AbortSignal, work: (path: string) => Promise<T>): Promise<T> {
    return this.#queue.run(kind, signal, () => {
      const path = this.path();
      if (!path || !existsSync(path)) throw new AgentError(`${this.program} was not found on this PC. See Connected apps in Settings.`);
      return work(path);
    });
  }

  protected check(path: string, args: readonly string[]) { return this.run(path, args, { timeout: CHECK_TIME }); }

  protected run(path: string, args: readonly string[], { input = '', cwd = tmpdir(), timeout = LIMIT_MINUTES * 60_000, signal, onLine }: RunOptions = {}): Promise<{ out: string; err: string; code: number | null }> {
    return new Promise((resolve, reject) => {
      // A script is only ever the stand-in that tests use. Windows cannot start one by itself.
      const [program, first] = path.endsWith('.mjs') ? ['node', [path]] : [path, []];
      const child = spawn(program, [...first, ...args], { cwd, env: this.clean(this.parts.env ?? process.env), shell: false, windowsHide: true, stdio: 'pipe' });
      this.#running.add(child);
      let out = '';
      let err = '';
      let rest = '';
      let late = false;
      const stop = () => child.kill();
      const timer = setTimeout(() => { late = true; child.kill(); }, timeout);
      signal?.addEventListener('abort', stop, { once: true });
      child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
        if (!onLine) { if (out.length < 20_000_000) out += chunk; return; }
        const lines = (rest + chunk).split('\n');
        rest = lines.pop() ?? '';
        for (const line of lines) if (line.trim()) onLine(line);
      });
      child.stderr.setEncoding('utf8').on('data', (chunk: string) => { if (err.length < 20_000) err += chunk; });
      child.stdin.on('error', () => { /* The program stopped before reading everything. Its own message says why. */ });
      const done = () => { clearTimeout(timer); signal?.removeEventListener('abort', stop); this.#running.delete(child); };
      child.once('error', () => { done(); reject(new AgentError(`${this.program} could not be started. Choose its program again in Settings.`)); });
      child.once('close', (code) => {
        done();
        if (rest.trim()) onLine?.(rest);
        if (late) reject(new AgentError(`${this.name} took longer than ${Math.round(timeout / 60_000) || 1} minutes, so Cobalt stopped it.`)); else resolve({ out, err, code });
      });
      child.stdin.end(input);
    });
  }
}

const HOUR = 3_600_000;

/** An empty folder of its own for one call. What was written there about the owner is gone afterwards. */
export async function inEmptyFolder<T>(work: (dir: string) => Promise<T>): Promise<T> {
  // One can stay behind when the PC loses power in the middle of a call.
  for (const name of readdirSync(tmpdir())) if (name.startsWith(FOLDER)) { const old = join(tmpdir(), name); try { if (Date.now() - statSync(old).mtimeMs > HOUR) rmSync(old, { recursive: true, force: true }); } catch { /* Gone already. */ } }
  const dir = mkdtempSync(join(tmpdir(), FOLDER));
  try { return await work(dir); } finally { try { rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); } catch { /* Still in use. The next call clears it later. */ } }
}

export const without = (env: NodeJS.ProcessEnv, names: RegExp): NodeJS.ProcessEnv =>
  Object.fromEntries(Object.entries(env).filter(([name]) => !names.test(name) && !/^(ELECTRON_RUN_AS_NODE|NODE_OPTIONS)$/i.test(name)));

/** The first of the usual places that exists, then every folder on the PATH. */
export function findProgram(env: NodeJS.ProcessEnv, program: string, usual: (string | undefined | false | '')[], exists: (path: string) => boolean, windows: boolean): string | null {
  const path = (env['PATH'] ?? env['Path'] ?? '').split(windows ? ';' : delimiter).filter((p) => isAbsolute(p) || /^[A-Za-z]:\\/.test(p));
  return [...usual.filter((p): p is string => Boolean(p)), ...path.map((p) => join(p, windows ? `${program}.exe` : program))].find(exists) ?? null;
}

// ---------- Replies in a fixed shape ----------

export const shapeOf = (schema: ZodType): Record<string, unknown> => {
  const { $schema: _, ...shape } = z.toJSONSchema(schema, { target: 'draft-7' }) as Record<string, unknown>;
  return shape;
};

/** Reads the JSON in a reply that may have words or a code fence around it, and checks its shape. */
export function readShape<T>(name: string, text: string, schema: ZodType<T>): T {
  const from = text.indexOf('{');
  let data: unknown = null;
  try { data = JSON.parse(text.slice(from, text.lastIndexOf('}') + 1)); } catch { /* Reported below. */ }
  const parsed = schema.safeParse(withoutNulls(data));
  if (!parsed.success) throw new AgentError(`${name}'s reply was incomplete, so nothing was saved. Try again.`);
  return parsed.data;
}

function withoutNulls(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutNulls);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== null).map(([k, v]) => [k, withoutNulls(v)]));
}
