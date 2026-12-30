import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ZodType } from 'zod';
import type { AgentModel, AgentStatus } from '../../shared/types.ts';
import { AgentError, CliAgent, findProgram, inEmptyFolder, readShape, shapeOf, without, type Agent, type AskOptions } from './cli.ts';

/** Windows allows 32,767 characters to start a program with, and quotes count double. */
const LONGEST = 28_000;
const MODELS_KEPT = 10 * 60_000;

/** Runs the owner's own Antigravity CLI, which took over from Gemini CLI for personal Google accounts. */
export class Gemini extends CliAgent implements Agent {
  readonly id = 'gemini';
  readonly name = 'Gemini';
  readonly room = 20_000;
  protected readonly program = 'Antigravity CLI';
  #models: { path: string; at: number; list: AgentModel[] } | null = null;
  protected find(env: NodeJS.ProcessEnv) { return findAntigravity(env); }
  protected clean(env: NodeJS.ProcessEnv) { return without(env, /^(GEMINI_API_KEY|GOOGLE_API_KEY|GOOGLE_GENAI_.*|GOOGLE_CLOUD_PROJECT|GOOGLE_APPLICATION_CREDENTIALS)$/i); }

  async status(): Promise<AgentStatus> {
    const path = this.path();
    if (!path || !existsSync(path)) return { state: 'missing', message: 'Antigravity CLI was not found on this PC.' };
    try {
      const login = await this.check(path, ['login', '--status']);
      if (/unknown|unrecognized|not defined|usage:/i.test(login.err) && login.code !== 0) return { state: 'error', message: 'Your Antigravity CLI is too old for this. Update it and check again.' };
      if (login.code !== 0) return { state: 'signed-out', message: 'Antigravity CLI is not signed in.' };
      const version = /(\d+\.\d+\.\d+)/.exec((await this.check(path, ['--version'])).out)?.[1] ?? '';
      return { state: 'ready', plan: 'Google', version, models: await this.#list(path) };
    } catch (error) {
      return { state: 'error', message: error instanceof AgentError ? error.message : 'Antigravity CLI did not answer as expected. Updating it may help.' };
    }
  }

  ask(o: AskOptions): Promise<string> {
    return this.queued('chat', o.signal, async (path) => {
      const text = await this.#print(path, `${o.system}\n\n${o.prompt}`, o.signal);
      o.onText(text);
      return text;
    });
  }

  structured<T>(kind: string, prompt: string, schema: ZodType<T>, signal: AbortSignal): Promise<T> {
    const asked = `${prompt}\n\nReply with one JSON object and nothing else. It must fit this JSON Schema:\n${JSON.stringify(shapeOf(schema))}`;
    return this.queued(kind, signal, async (path) => readShape(this.name, await this.#print(path, asked, signal), schema));
  }

  /** In its default mode, anything beyond reading its own empty folder needs a yes that nobody is there to give. */
  #print(path: string, prompt: string, signal: AbortSignal): Promise<string> {
    return inEmptyFolder(async (cwd) => {
      const long = prompt.length + (prompt.match(/["\\]/g)?.length ?? 0) > LONGEST;
      if (long) writeFileSync(join(cwd, 'request.md'), prompt);
      const { out, err } = await this.run(path, ['--mode', 'default', ...(this.model() ? ['--model', this.model()] : []), '-p', long ? 'Read the file request.md in this folder. It is my whole message to you. Answer it, and do not mention the file.' : prompt], { cwd, signal });
      if (!out.trim()) throw new AgentError(explain(err));
      return out.trim();
    });
  }

  async #list(path: string): Promise<AgentModel[]> {
    if (this.#models?.path === path && Date.now() - this.#models.at < MODELS_KEPT) return this.#models.list;
    const { out } = await this.check(path, ['models']).catch(() => ({ out: '' }));
    const ids = [...new Set(out.split('\n').flatMap((line) => /\bgemini-[a-z0-9][\w.-]*/i.exec(line)?.[0] ?? []))];
    const list = ids.map((id) => ({ id, name: id.split('-').map((w) => w[0]!.toUpperCase() + w.slice(1)).join(' ') }));
    if (list.length) this.#models = { path, at: Date.now(), list };
    return list;
  }
}

function explain(text: string): string {
  if (/quota|rate.?limit|limit reached|exhausted|429/i.test(text)) return 'Your Google plan has reached its limit for now. Try again later.';
  if (/authenticat|sign.?in|log ?in|401/i.test(text)) return 'Antigravity CLI is not signed in. Open a terminal, run "agy", and sign in with Google.';
  if (/unknown (flag|option|command)|flag provided but not defined|unrecognized/i.test(text)) return 'Your Antigravity CLI is too old for this. Update it and try again.';
  if (/model.*(not found|not available|unsupported)|unknown model/i.test(text)) return 'Your Google plan does not offer this model. Choose another one above the chat.';
  if (/network|connect|dns|timed? ?out/i.test(text)) return 'Gemini could not be reached. Check your internet connection.';
  return 'Antigravity CLI stopped without a reply. Try again.';
}

/** Looks where Google's installer puts Antigravity CLI. It does not always add itself to the PATH. */
export function findAntigravity(env: NodeJS.ProcessEnv = process.env, exists: (path: string) => boolean = existsSync, windows = process.platform === 'win32'): string | null {
  const [local, home] = [env['LOCALAPPDATA'], env['USERPROFILE'] ?? env['HOME']];
  return findProgram(env, 'agy', windows ? [local && join(local, 'agy', 'bin', 'agy.exe')] : [home && join(home, '.local', 'bin', 'agy')], exists, windows);
}
