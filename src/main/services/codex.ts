import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ZodType } from 'zod';
import type { AgentModel, AgentStatus } from '../../shared/types.ts';
import { AgentError, CliAgent, findProgram, inEmptyFolder, readShape, SEARCH_TIME, shapeOf, without, type Agent, type AskOptions } from './cli.ts';

/**
 * Codex's own "read-only" mode still lets the model run commands that read any file on the PC.
 * With these switched off it can do nothing but answer.
 */
const TOOLS = ['shell_tool', 'unified_exec', 'code_mode_host', 'apps', 'plugins', 'hooks', 'browser_use', 'browser_use_external', 'browser_use_full_cdp_access', 'computer_use', 'image_generation', 'view_image', 'multi_agent', 'tool_suggest', 'goals'];
const OLD = 'This version of Codex does not let Cobalt switch off its access to your files, so it was not started. Update Codex and check again.';

interface CodexEvent { type?: string; message?: string; error?: { message?: string }; item?: { type?: string; text?: string; status?: string; message?: string } }

/** Runs the owner's own Codex, signed in with their ChatGPT plan. */
export class Codex extends CliAgent implements Agent {
  readonly id = 'gpt';
  readonly name = 'GPT';
  readonly room = 90_000;
  protected readonly program = 'Codex CLI';
  #known: { path: string; version: string; off: string[]; models: AgentModel[] } | null = null;
  protected find(env: NodeJS.ProcessEnv) { return findCodex(env); }
  protected clean(env: NodeJS.ProcessEnv) { return without(env, /^(OPENAI_|AZURE_OPENAI_|CODEX_API_KEY$|CODEX_ACCESS_TOKEN$|AWS_BEARER_TOKEN_BEDROCK$)/i); }

  async status(): Promise<AgentStatus> {
    const path = this.path();
    if (!path || !existsSync(path)) return { state: 'missing', message: 'Codex was not found on this PC.' };
    try {
      const refused = await this.#refusal(path);
      if (refused) return { state: 'signed-out', message: refused };
      const { version, models } = await this.#about(path);
      return { state: 'ready', plan: 'ChatGPT', version, models };
    } catch (error) {
      return { state: 'error', message: error instanceof AgentError ? error.message : 'Codex did not answer as expected. Updating it may help.' };
    }
  }

  ask(o: AskOptions): Promise<string> {
    return this.queued('chat', o.signal, (path) => inEmptyFolder((cwd) => this.#exec(path, cwd, `${o.system}\n\n${o.prompt}`, [], o.signal, o.onText)));
  }

  structured<T>(kind: string, prompt: string, schema: ZodType<T>, signal: AbortSignal): Promise<T> {
    return this.#shaped(kind, prompt, schema, signal, false);
  }

  /** Codex does not say which results it was shown. */
  async search<T>(kind: string, prompt: string, schema: ZodType<T>, signal: AbortSignal): Promise<{ value: T; seen: string }> {
    return { value: await this.#shaped(kind, prompt, schema, signal, true), seen: '' };
  }

  #shaped<T>(kind: string, prompt: string, schema: ZodType<T>, signal: AbortSignal, web: boolean): Promise<T> {
    return this.queued(kind, signal, (path) => inEmptyFolder(async (cwd) => {
      const file = join(cwd, 'shape.json');
      writeFileSync(file, JSON.stringify(strictShape(shapeOf(schema))));
      return readShape(this.name, await this.#exec(path, cwd, prompt, ['--output-schema', file], signal, undefined, web), schema);
    }));
  }

  async #exec(path: string, cwd: string, prompt: string, more: string[], signal: AbortSignal, onText?: (text: string) => void, web = false): Promise<string> {
    // Checked before every call, because an API key saved since the last one would be charged.
    const refused = await this.#refusal(path);
    if (refused) throw new AgentError(refused);
    const { off } = await this.#about(path);
    const guard = new AbortController();
    let text = '';
    let problem = '';
    let finished = false;
    const { err } = await this.run(path, [
      'exec', '--json', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config', '--ignore-rules', '-s', 'read-only', '-C', cwd, '--web-search', web ? 'live' : 'disabled', '--no-subagents',
      ...off.flatMap((name) => ['-c', `features.${name}=false`]), ...(this.model() ? ['-m', this.model()] : []), ...more, '-',
    ], { input: prompt, cwd, signal: AbortSignal.any([signal, guard.signal]), ...(web ? { timeout: SEARCH_TIME } : {}), onLine: (line) => {
      let event: CodexEvent;
      try { event = JSON.parse(line) as CodexEvent; } catch { return; }
      const { item } = event;
      // None of these can happen with the tools off. If a later Codex does it another way, it is stopped here.
      if (item?.type === 'command_execution' || item?.type === 'mcp_tool_call' || (item?.type === 'file_change' && item.status === 'completed')) guard.abort();
      // Between searches it says what it does next. Only its last words are the answer.
      if (web && event.type === 'item.completed' && item?.type === 'agent_message' && item.text) text = item.text;
      else if (event.type === 'item.completed' && item?.type === 'agent_message' && item.text) { const next = `${text ? '\n\n' : ''}${item.text}`; text += next; onText?.(next); }
      if (event.type === 'turn.completed') finished = true;
      // Codex also reports a lost connection this way, and then goes on by itself.
      if (event.type === 'error' || event.type === 'turn.failed') problem = event.error?.message ?? event.message ?? 'failed';
    } });
    if (guard.signal.aborted) throw new AgentError('Codex tried to use a tool, which Cobalt does not allow, so it was stopped.');
    if (!text || !finished) throw new AgentError(explain(problem || err));
    return text.trim();
  }

  /** Why this sign-in cannot be used, or an empty text. Only a ChatGPT plan is ever used. */
  async #refusal(path: string): Promise<string> {
    const { out, err } = await this.check(path, ['login', 'status']);
    const said = `${out}\n${err}`;
    if (/logged in using chatgpt/i.test(said)) return '';
    if (/api key|bedrock|workload/i.test(said)) return 'Codex is using an API key that is charged per use, not your ChatGPT plan.';
    if (/logged in using .*token/i.test(said)) return '';
    return 'Codex is not signed in.';
  }

  async #about(path: string) {
    const version = /(\d+\.\d+\.\d+)/.exec((await this.check(path, ['--version'])).out)?.[1] ?? '';
    if (this.#known?.path === path && this.#known.version === version) return this.#known;
    const [features, catalog] = await Promise.all([this.check(path, ['features', 'list']), this.check(path, ['debug', 'models'])]);
    const names = new Set(features.out.split('\n').map((l) => l.trim().split(/\s+/)[0]));
    if (!names.has('shell_tool') || !names.has('unified_exec')) throw new AgentError(OLD);
    let models: AgentModel[] = [];
    try {
      const list = (JSON.parse(catalog.out) as { models: { slug: string; display_name?: string; visibility?: string }[] }).models;
      models = list.filter((m) => m.visibility === 'list').map((m) => ({ id: m.slug, name: (m.display_name ?? m.slug).replaceAll('-', ' ').replace(/^GPT /, 'GPT-') }));
    } catch { /* Without a list, Codex chooses the model. */ }
    this.#known = { path, version, off: TOOLS.filter((t) => names.has(t)), models };
    return this.#known;
  }
}

function explain(text: string): string {
  if (/usage limit|rate.?limit|limit reached|quota|too many requests|429/i.test(text)) return `Your ChatGPT plan has reached its limit for now. ${/try again[^.\n]*|resets?[^.\n]*/i.exec(text)?.[0] ?? ''}`.trim();
  if (/not logged in|log ?in|unauthorized|401|token.*(expired|revoked)/i.test(text)) return 'Codex is not signed in. Open a terminal, run "codex login", and sign in with ChatGPT.';
  if (/not supported|does not exist|model.*not (found|available)|requires a newer version/i.test(text)) return 'Your ChatGPT plan or Codex version does not offer this model. Choose another one above the chat.';
  if (/unexpected argument|unknown (configuration|feature)|unrecognized/i.test(text)) return OLD;
  if (/network|connect|timed? ?out|dns|stream disconnected/i.test(text)) return 'GPT could not be reached. Check your internet connection.';
  return 'Codex stopped without a reply. Try again.';
}

/** OpenAI only accepts shapes in which every field is required. A field that may be missing becomes one that may be null. */
export function strictShape(shape: unknown): unknown {
  if (Array.isArray(shape)) return shape.map(strictShape);
  if (shape === null || typeof shape !== 'object') return shape;
  const { type, properties, required, items, anyOf, enum: values, const: only, description } = shape as Record<string, unknown>;
  const fields = properties as Record<string, unknown> | undefined;
  return {
    ...(type ? { type } : {}), ...(description ? { description } : {}), ...(values ? { enum: values } : only === undefined ? {} : { enum: [only] }),
    ...(items ? { items: strictShape(items) } : {}), ...(anyOf ? { anyOf: strictShape(anyOf) } : {}),
    ...(fields ? {
      properties: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, (required as string[] | undefined)?.includes(k) ? strictShape(v) : { anyOf: [strictShape(v), { type: 'null' }] }])),
      required: Object.keys(fields), additionalProperties: false,
    } : {}),
  };
}

/** Looks where OpenAI's installer, WinGet and npm put Codex. */
export function findCodex(env: NodeJS.ProcessEnv = process.env, exists: (path: string) => boolean = existsSync, windows = process.platform === 'win32'): string | null {
  const [local, roaming, home] = [env['LOCALAPPDATA'], env['APPDATA'], env['USERPROFILE'] ?? env['HOME']];
  // npm adds a script Windows cannot start by itself. The program it starts lies deeper.
  const inPackage = ['@openai', 'codex-win32-x64', 'vendor', 'x86_64-pc-windows-msvc', 'bin', 'codex.exe'];
  return findProgram(env, 'codex', windows ? [
    env['CODEX_INSTALL_DIR'] && join(env['CODEX_INSTALL_DIR'], 'codex.exe'), local && join(local, 'Programs', 'OpenAI', 'Codex', 'bin', 'codex.exe'), local && join(local, 'Microsoft', 'WinGet', 'Links', 'codex.exe'),
    roaming && join(roaming, 'npm', 'node_modules', '@openai', 'codex', 'node_modules', ...inPackage), roaming && join(roaming, 'npm', 'node_modules', ...inPackage),
  ] : [home && join(home, '.local', 'bin', 'codex')], exists, windows);
}
