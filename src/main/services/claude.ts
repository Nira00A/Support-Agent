import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { ZodType } from 'zod';
import type { AgentStatus } from '../../shared/types.ts';
import { AgentError, CliAgent, findProgram, inEmptyFolder, SEARCH_TIME, shapeOf, without, type Agent, type AskOptions } from './cli.ts';

/** Claude Code's settings files can hold an API key, which would win over the plan and be charged. */
const NO_SETTINGS = ['--setting-sources', ''];
const SAFE = [...NO_SETTINGS, '--restricted', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence', '--permission-prompts', 'none'];
/** Claude Code knows these names, and each stands for the newest model of its size. */
const MODELS = [{ id: 'opus', name: 'Opus' }, { id: 'sonnet', name: 'Sonnet' }, { id: 'haiku', name: 'Haiku' }];

/** Runs the owner's own Claude Code, signed in with their own plan. Cobalt never sees the login. */
export class ClaudeCode extends CliAgent implements Agent {
  readonly id = 'claude';
  readonly name = 'Claude';
  readonly room = null;
  protected readonly program = 'Claude Code';
  protected find(env: NodeJS.ProcessEnv) { return findClaude(env); }
  protected clean(env: NodeJS.ProcessEnv) { return cleanEnv(env); }

  async status(): Promise<AgentStatus> {
    const path = this.path();
    if (!path || !existsSync(path)) return { state: 'missing', message: 'Claude Code was not found on this PC.' };
    try {
      const version = (await this.check(path, ['--version'])).out.trim().split(' ')[0] ?? '';
      const { out } = await this.check(path, [...NO_SETTINGS, 'auth', 'status']);
      const auth = JSON.parse(out) as { loggedIn?: boolean; authMethod?: string; apiKeySource?: string; subscriptionType?: string };
      if (!auth.loggedIn) return { state: 'signed-out', message: 'Claude Code is not signed in.' };
      // Only a plan is ever used. An account that pays per call is refused, so it cannot be charged.
      if (/api|console|key/i.test(auth.authMethod ?? '')) return { state: 'signed-out', message: `Claude Code is using an API key that is charged per use${auth.apiKeySource ? ` (${auth.apiKeySource})` : ''}, not your Claude plan.` };
      return { state: 'ready', plan: auth.subscriptionType ? auth.subscriptionType[0]!.toUpperCase() + auth.subscriptionType.slice(1) : '', version, models: MODELS };
    } catch (error) {
      return { state: 'error', message: error instanceof AgentError ? error.message : 'Claude Code did not answer as expected. Updating it may help.' };
    }
  }

  /** Claude may read the given folders and nothing else. */
  ask(o: AskOptions): Promise<string> {
    const args = ['-p', ...SAFE, '--tools', 'Read,Glob,Grep', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--append-system-prompt', o.system, ...(o.dirs.length ? ['--add-dir', ...o.dirs] : []), ...this.#choice()];
    return this.queued('chat', o.signal, async (path) => {
      let final: Result | null = null;
      let text = '';
      const { err } = await this.run(path, args, { input: o.prompt, cwd: o.cwd, signal: o.signal, onLine: (line) => {
        const event = parse(line);
        if (!event) return;
        if (event.type === 'stream_event' && event.event?.type === 'content_block_delta' && event.event.delta?.type === 'text_delta') { text += event.event.delta.text ?? ''; o.onText(event.event.delta.text ?? ''); }
        if (event.type === 'stream_event' && event.event?.type === 'message_start' && text && !text.endsWith('\n\n')) { text += '\n\n'; o.onText('\n\n'); }
        if (event.type === 'assistant') for (const part of event.message?.content ?? []) if (part.type === 'tool_use') o.onTool(toolText(part.name ?? '', part.input ?? {}));
        this.#noteLimit(event);
        if (event.type === 'result') final = event;
      } });
      check(final, err);
      return text.trim() || (final as Result | null)?.result || '';
    });
  }

  structured<T>(kind: string, prompt: string, schema: ZodType<T>, signal: AbortSignal): Promise<T> {
    const args = ['-p', ...SAFE, '--tools', '', '--output-format', 'json', '--json-schema', JSON.stringify(shapeOf(schema)), ...this.#choice()];
    return this.queued(kind, signal, (path) => inEmptyFolder(async (cwd) => {
      const { out, err } = await this.run(path, args, { input: prompt, cwd, signal });
      let result: Result | null = null;
      try {
        const reply = JSON.parse(out) as Result | Result[];
        const all = Array.isArray(reply) ? reply : [reply];
        for (const event of all) this.#noteLimit(event);
        result = all.findLast((r) => r.type === 'result') ?? null;
      } catch { /* Reported below. */ }
      return shaped(result, err, schema);
    }));
  }

  /** Only WebSearch, and not the tool that opens an address: a page could use that to carry a resume away. */
  search<T>(kind: string, prompt: string, schema: ZodType<T>, signal: AbortSignal): Promise<{ value: T; seen: string }> {
    const args = ['-p', ...SAFE, '--tools', 'WebSearch', '--allowedTools', 'WebSearch', '--output-format', 'stream-json', '--verbose', '--json-schema', JSON.stringify(shapeOf(schema)), ...this.#choice()];
    return this.queued(kind, signal, (path) => inEmptyFolder(async (cwd) => {
      let result: Result | null = null;
      let seen = '';
      const { err } = await this.run(path, args, { input: prompt, cwd, signal, timeout: SEARCH_TIME, onLine: (line) => {
        const event = parse(line);
        if (!event) return;
        this.#noteLimit(event);
        if (event.type === 'user') seen += line;
        if (event.type === 'result') result = event;
      } });
      const value = shaped(result, err, schema);
      // An answer without a search would be jobs from memory, which are made up or long gone.
      if (!seen) throw new AgentError('Claude answered without searching the web, so nothing was saved. Try again.');
      return { value, seen };
    }));
  }

  #choice(): string[] { return this.model() ? ['--model', this.model()] : []; }

  #noteLimit(event: ClaudeEvent) {
    const window = event.type === 'rate_limit_event' ? event.rate_limit_info?.unifiedWindows?.five_hour : undefined;
    if (window?.utilization !== undefined) this.usage = { percent: Math.round(window.utilization <= 1 ? window.utilization * 100 : window.utilization), resetsAt: window.resetsAt ? new Date(typeof window.resetsAt === 'number' ? window.resetsAt * 1000 : window.resetsAt).toISOString() : null };
  }
}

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
  if (/limit (reached|will reset)|usage limit|hit your .*limit|rate.?limit|out of .*usage/i.test(text)) throw new AgentError(`Your Claude plan has reached its limit for now. ${result?.result ?? ''}`.trim());
  if (/log ?in|authenticat|credential|401|oauth/i.test(text)) throw new AgentError('Claude Code is not signed in. Open a terminal, run "claude", and sign in with your Claude plan.');
  if (/unknown option|unknown argument/i.test(text)) throw new AgentError('Your Claude Code is too old for this. Open a terminal and run "claude update".');
  if (/ENOTFOUND|ECONN|network|fetch failed|connection/i.test(text)) throw new AgentError('Claude could not be reached. Check your internet connection.');
  throw new AgentError(result?.result?.slice(0, 300) || 'Claude Code stopped without a reply. Try again.');
}

function shaped<T>(result: Result | null, err: string, schema: ZodType<T>): T {
  check(result, err);
  const parsed = schema.safeParse(result!.structured_output);
  if (!parsed.success) throw new AgentError('Claude\'s reply was incomplete, so nothing was saved. Try again.');
  return parsed.data;
}

function toolText(name: string, input: Record<string, unknown>): string {
  const file = String(input['file_path'] ?? input['path'] ?? '').split(/[\\/]/).pop() ?? '';
  return name === 'Read' ? `Reading ${file}` : name === 'Grep' ? `Searching for "${String(input['pattern'] ?? '').slice(0, 60)}"` : 'Looking through your files';
}

/** Leaves out anything that would make Claude Code bill an account instead of using the plan. */
export const cleanEnv = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv => without(env, /^(ANTHROPIC_|CLAUDE_CODE_USE_|AWS_BEARER_TOKEN_BEDROCK$|CLAUDECODE$)/i);

/** Looks where Claude Code's installers put it. */
export function findClaude(env: NodeJS.ProcessEnv = process.env, exists: (path: string) => boolean = existsSync, windows = process.platform === 'win32'): string | null {
  const home = env['USERPROFILE'] ?? env['HOME'];
  const name = windows ? 'claude.exe' : 'claude';
  return findProgram(env, 'claude', [
    home && join(home, '.local', 'bin', name),
    env['LOCALAPPDATA'] && join(env['LOCALAPPDATA'], 'Microsoft', 'WinGet', 'Links', name),
    env['APPDATA'] && join(env['APPDATA'], 'npm', 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe'),
  ], exists, windows);
}
