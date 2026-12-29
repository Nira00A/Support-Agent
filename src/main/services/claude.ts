import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, isAbsolute, join } from 'node:path';
import { z, type ZodType } from 'zod';
import type { ClaudeStatus } from '../../shared/types.ts';

const LIMIT_MINUTES = 5;
/** Claude Code's settings files can hold an API key, which would win over the plan and be charged. */
const NO_SETTINGS = ['--setting-sources', ''];
const SAFE = [...NO_SETTINGS, '--restricted', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence', '--permission-prompts', 'none'];

export interface ClaudeUsage { percent: number; resetsAt: string | null }
export interface AskOptions { prompt: string; system: string; cwd: string; dirs: readonly string[]; signal: AbortSignal; onText: (delta: string) => void; onTool: (text: string) => void }

/** Runs the owner's own Claude Code, signed in with their own plan. Cobalt never sees the login. */
export class ClaudeCode {
  readonly #chosen: () => string;
  readonly #log: (kind: string, ok: boolean) => void;
  readonly #env: NodeJS.ProcessEnv;
  readonly #extra: readonly string[];
  #turn: Promise<unknown> = Promise.resolve();
  #running = new Set<ChildProcessWithoutNullStreams>();
  usage: ClaudeUsage | null = null;

  constructor(parts: { chosen: () => string; log: (kind: string, ok: boolean) => void; env?: NodeJS.ProcessEnv; extra?: readonly string[] }) {
    this.#chosen = parts.chosen;
    this.#log = parts.log;
    this.#env = parts.env ?? process.env;
    this.#extra = parts.extra ?? [];
  }

  path(): string | null { return this.#chosen() || findClaude(this.#env); }

  async status(): Promise<ClaudeStatus> {
    const path = this.path();
    if (!path || !existsSync(path)) return { state: 'missing', message: 'Claude Code was not found on this PC.' };
    try {
      const version = (await this.#run(path, ['--version'], '', tmpdir(), 15_000)).out.trim().split(' ')[0] ?? '';
      const { out } = await this.#run(path, [...NO_SETTINGS, 'auth', 'status'], '', tmpdir(), 15_000);
      const auth = JSON.parse(out) as { loggedIn?: boolean; authMethod?: string; apiKeySource?: string; subscriptionType?: string };
      if (!auth.loggedIn) return { state: 'signed-out', message: 'Claude Code is not signed in.' };
      // Only a plan is ever used. An account that pays per call is refused, so it cannot be charged.
      if (/api|console|key/i.test(auth.authMethod ?? '')) return { state: 'signed-out', message: `Claude Code is using an API key that is charged per use${auth.apiKeySource ? ` (${auth.apiKeySource})` : ''}, not your Claude plan.` };
      return { state: 'ready', plan: auth.subscriptionType ? auth.subscriptionType[0]!.toUpperCase() + auth.subscriptionType.slice(1) : '', version, path };
    } catch (error) {
      return { state: 'error', message: error instanceof ClaudeError ? error.message : 'Claude Code did not answer as expected. Updating it may help.' };
    }
  }

  /** A reply shown as it is written. Claude may read the given folders and nothing else. */
  ask(o: AskOptions): Promise<string> {
    const args = ['-p', ...SAFE, '--tools', 'Read,Glob,Grep', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--append-system-prompt', o.system, ...(o.dirs.length ? ['--add-dir', ...o.dirs] : [])];
    return this.#queued('chat', o.signal, async (path) => {
      let final: Result | null = null;
      let text = '';
      const { err } = await this.#run(path, args, o.prompt, o.cwd, LIMIT_MINUTES * 60_000, o.signal, (line) => {
        const event = parse(line);
        if (!event) return;
        if (event.type === 'stream_event' && event.event?.type === 'content_block_delta' && event.event.delta?.type === 'text_delta') { text += event.event.delta.text ?? ''; o.onText(event.event.delta.text ?? ''); }
        if (event.type === 'stream_event' && event.event?.type === 'message_start' && text && !text.endsWith('\n\n')) { text += '\n\n'; o.onText('\n\n'); }
        if (event.type === 'assistant') for (const part of event.message?.content ?? []) if (part.type === 'tool_use') o.onTool(toolText(part.name ?? '', part.input ?? {}));
        this.#noteLimit(event);
        if (event.type === 'result') final = event;
      });
      check(final, err);
      return text.trim() || (final as Result | null)?.result || '';
    });
  }

  /** One reply in a fixed shape, with every tool switched off. Used on text from the internet. */
  async structured<T>(kind: string, prompt: string, schema: ZodType<T>, signal: AbortSignal): Promise<T> {
    const shape = JSON.stringify(z.toJSONSchema(schema, { target: 'draft-7' }));
    return this.#queued(kind, signal, async (path) => {
      const cwd = join(tmpdir(), 'cobalt-claude');
      mkdirSync(cwd, { recursive: true });
      const { out, err } = await this.#run(path, ['-p', ...SAFE, '--tools', '', '--output-format', 'json', '--json-schema', shape], prompt, cwd, LIMIT_MINUTES * 60_000, signal);
      let result: Result | null = null;
      try {
        const reply = JSON.parse(out) as Result | Result[];
        const all = Array.isArray(reply) ? reply : [reply];
        for (const event of all) this.#noteLimit(event);
        result = all.findLast((r) => r.type === 'result') ?? null;
      } catch { /* Reported below. */ }
      check(result, err);
      const parsed = schema.safeParse(result!.structured_output);
      if (!parsed.success) throw new ClaudeError('Claude\'s reply was incomplete, so nothing was saved. Try again.');
      return parsed.data;
    });
  }

  stop(): void { for (const child of this.#running) child.kill(); }

  /** One call at a time, so the plan's limit is never hit by several at once. */
  #queued<T>(kind: string, signal: AbortSignal, work: (path: string) => Promise<T>): Promise<T> {
    const next = this.#turn.then(async () => {
      if (signal.aborted) throw new ClaudeError('Stopped.');
      const path = this.path();
      if (!path || !existsSync(path)) throw new ClaudeError('Claude Code was not found on this PC. See Connected apps in Settings.');
      try {
        const value = await work(path);
        this.#log(kind, true);
        return value;
      } catch (error) {
        if (!signal.aborted) this.#log(kind, false);
        throw signal.aborted ? new ClaudeError('Stopped.') : error;
      }
    });
    this.#turn = next.catch(() => {});
    return next;
  }

  #noteLimit(event: ClaudeEvent) {
    const window = event.type === 'rate_limit_event' ? event.rate_limit_info?.unifiedWindows?.five_hour : undefined;
    if (window?.utilization !== undefined) this.usage = { percent: Math.round(window.utilization <= 1 ? window.utilization * 100 : window.utilization), resetsAt: window.resetsAt ? new Date(typeof window.resetsAt === 'number' ? window.resetsAt * 1000 : window.resetsAt).toISOString() : null };
  }

  #run(path: string, args: readonly string[], input: string, cwd: string, timeout: number, signal?: AbortSignal, onLine?: (line: string) => void): Promise<{ out: string; err: string }> {
    return new Promise((resolve, reject) => {
      // A script is only ever the stand-in that tests use. Windows cannot start one by itself.
      const [program, first] = path.endsWith('.mjs') ? ['node', [path]] : [path, []];
      const child = spawn(program, [...first, ...args, ...(args[0] === '-p' ? this.#extra : [])], { cwd, env: cleanEnv(this.#env), shell: false, windowsHide: true, stdio: 'pipe' });
      this.#running.add(child);
      let out = '';
      let err = '';
      let rest = '';
      const stop = () => child.kill();
      const timer = setTimeout(() => { err = 'timeout'; child.kill(); }, timeout);
      signal?.addEventListener('abort', stop, { once: true });
      child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
        if (!onLine) { if (out.length < 20_000_000) out += chunk; return; }
        const lines = (rest + chunk).split('\n');
        rest = lines.pop() ?? '';
        for (const line of lines) if (line.trim()) onLine(line);
      });
      child.stderr.setEncoding('utf8').on('data', (chunk: string) => { if (err.length < 20_000) err += chunk; });
      child.stdin.on('error', () => { /* Claude stopped before reading everything. Its own message says why. */ });
      const done = () => { clearTimeout(timer); signal?.removeEventListener('abort', stop); this.#running.delete(child); };
      child.once('error', () => { done(); reject(new ClaudeError('Claude Code could not be started. Choose its program again in Settings.')); });
      child.once('close', () => { done(); if (rest.trim()) onLine?.(rest); if (err === 'timeout') reject(new ClaudeError('Claude took longer than 5 minutes, so Cobalt stopped it.')); else resolve({ out, err }); });
      child.stdin.end(input);
    });
  }
}

export class ClaudeError extends Error {}

interface Result { type: string; result?: string; is_error?: boolean; subtype?: string; structured_output?: unknown }
interface ClaudeEvent extends Result {
  event?: { type?: string; delta?: { type?: string; text?: string } };
  message?: { content?: { type: string; name?: string; input?: Record<string, unknown> }[] };
  rate_limit_info?: { unifiedWindows?: { five_hour?: { utilization?: number; resetsAt?: number | string } } };
}
const parse = (line: string): ClaudeEvent | null => { try { return JSON.parse(line) as ClaudeEvent; } catch { return null; } };

function check(result: Result | null, err: string): void {
  if (result && !result.is_error) return;
  const text = `${result?.result ?? ''} ${err}`;
  if (/limit (reached|will reset)|usage limit|hit your .*limit|rate.?limit|out of .*usage/i.test(text)) throw new ClaudeError(`Your Claude plan has reached its limit for now. ${result?.result ?? ''}`.trim());
  if (/log ?in|authenticat|credential|401|oauth/i.test(text)) throw new ClaudeError('Claude Code is not signed in. Open a terminal, run "claude", and sign in with your Claude plan.');
  if (/unknown option|unknown argument/i.test(text)) throw new ClaudeError('Your Claude Code is too old for this. Open a terminal and run "claude update".');
  if (/ENOTFOUND|ECONN|network|fetch failed|connection/i.test(text)) throw new ClaudeError('Claude could not be reached. Check your internet connection.');
  throw new ClaudeError(result?.result?.slice(0, 300) || 'Claude Code stopped without a reply. Try again.');
}

function toolText(name: string, input: Record<string, unknown>): string {
  const file = String(input['file_path'] ?? input['path'] ?? '').split(/[\\/]/).pop() ?? '';
  return name === 'Read' ? `Reading ${file}` : name === 'Grep' ? `Searching for "${String(input['pattern'] ?? '').slice(0, 60)}"` : 'Looking through your files';
}

/** Leaves out anything that would make Claude Code bill an account instead of using the plan. */
export function cleanEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([name]) => !/^(ANTHROPIC_|CLAUDE_CODE_USE_|AWS_BEARER_TOKEN_BEDROCK$|CLAUDECODE$|ELECTRON_RUN_AS_NODE$|NODE_OPTIONS$)/i.test(name)));
}

/** Looks where Claude Code's installers put it. */
export function findClaude(env: NodeJS.ProcessEnv = process.env, exists: (path: string) => boolean = existsSync, windows = process.platform === 'win32'): string | null {
  const home = env['USERPROFILE'] ?? env['HOME'] ?? '';
  const name = windows ? 'claude.exe' : 'claude';
  const path = (env['PATH'] ?? env['Path'] ?? '').split(windows ? ';' : delimiter).filter((p) => isAbsolute(p) || /^[A-Za-z]:\\/.test(p));
  const npm = env['APPDATA'] ? [join(env['APPDATA'], 'npm', 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe')] : [];
  const usual = [home && join(home, '.local', 'bin', name), env['LOCALAPPDATA'] && join(env['LOCALAPPDATA'], 'Microsoft', 'WinGet', 'Links', name), ...npm].filter((p): p is string => Boolean(p));
  return [...usual, ...path.map((p) => join(p, name))].find(exists) ?? null;
}
