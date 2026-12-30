import { request } from 'node:http';
import type { ZodType } from 'zod';
import type { AgentModel, AgentStatus } from '../../shared/types.ts';
import { AgentError, Queue, readShape, shapeOf, type Agent, type AgentParts, type AskOptions, type Usage } from './cli.ts';

const HOME = 'http://127.0.0.1:11434';
const LIMIT = 15 * 60_000;
/** Models that turn text into numbers and cannot answer. */
const NOT_CHAT = /embed|bge-|minilm/i;
const isCloud = (name: string) => /[-:]cloud$/.test(name);

interface Chunk { error?: string; message?: { content?: string; thinking?: string } }

/** DeepSeek, or any other model the owner runs with Ollama on this PC. */
export class Ollama implements Agent {
  readonly id = 'local';
  readonly name = 'The local model';
  readonly room = 16_000;
  usage: Usage | null = null;
  readonly #home: string;
  readonly #parts: AgentParts;
  readonly #queue: Queue;
  #stop = new AbortController();
  constructor(parts: AgentParts & { home?: string | undefined }) { this.#parts = parts; this.#home = parts.home ?? HOME; this.#queue = new Queue(parts.log); }

  async status(): Promise<AgentStatus> {
    try {
      const { version = '' } = JSON.parse(await this.#fetch('/api/version', null, 4000)) as { version?: string };
      const models = await this.#models();
      return models.length ? { state: 'ready', plan: '', version, models } : { state: 'no-model', message: 'Ollama is running, but has no model yet.' };
    } catch { return { state: 'missing', message: 'Ollama is not running on this PC.' }; }
  }

  ask(o: AskOptions): Promise<string> {
    return this.#queue.run('chat', o.signal, () => this.#chat([{ role: 'system', content: o.system }, { role: 'user', content: o.prompt }], o.signal, undefined, o.onText, () => o.onTool('Thinking')));
  }

  structured<T>(kind: string, prompt: string, schema: ZodType<T>, signal: AbortSignal): Promise<T> {
    const shape = shapeOf(schema);
    const content = `${prompt}\n\nReply with one JSON object and nothing else. It must fit this JSON Schema:\n${JSON.stringify(shape)}`;
    return this.#queue.run(kind, signal, async () => readShape(this.name, await this.#chat([{ role: 'user', content }], signal, shape), schema));
  }

  stop(): void { this.#stop.abort(); this.#stop = new AbortController(); }

  async #models(): Promise<AgentModel[]> {
    const { models = [] } = JSON.parse(await this.#fetch('/api/tags', null, 4000)) as { models?: { name: string }[] };
    return models.filter((m) => !NOT_CHAT.test(m.name)).map((m) => ({ id: m.name, name: m.name.replace(/:latest$/, ''), ...(isCloud(m.name) ? { cloud: true } : {}) }))
      .sort((a, b) => Number(a.cloud ?? false) - Number(b.cloud ?? false));
  }

  async #chat(messages: { role: string; content: string }[], signal: AbortSignal, shape?: object, onText?: (text: string) => void, onThinking?: () => void): Promise<string> {
    let list: AgentModel[];
    try { list = await this.#models(); } catch { throw new AgentError('Ollama is not running on this PC. Start it and try again.'); }
    const chosen = this.#parts.model?.() ?? '';
    // One that runs on Ollama's own servers is only used when the owner picked it.
    const model = list.find((m) => m.id === chosen) ?? list.find((m) => !m.cloud);
    if (!model) throw new AgentError(list.length ? 'Choose a model above the chat first. The ones Ollama has run on its own servers, not on this PC.' : 'Ollama has no model yet. See Connected apps in Settings.');
    const length = messages.reduce((n, m) => n + m.content.length, 0);
    let text = '';
    let shown = 0;
    let problem = '';
    const body = { model: model.id, messages, stream: true, options: { num_ctx: Math.min(32_768, Math.max(8192, Math.ceil(length / 3) + 3000)) }, ...(shape && !model.cloud ? { format: shape } : {}) };
    try {
      await this.#fetch('/api/chat', body, LIMIT, signal, (line) => {
        let chunk: Chunk;
        try { chunk = JSON.parse(line) as Chunk; } catch { return; }
        if (chunk.error) problem = chunk.error;
        if (chunk.message?.thinking) onThinking?.();
        text += chunk.message?.content ?? '';
        // Some models write their thinking into the reply. It is left out.
        const clean = said(text);
        if (clean.length > shown) { onText?.(clean.slice(shown)); shown = clean.length; } else if (!clean && text) onThinking?.();
      });
    } catch (error) { throw error instanceof AgentError ? error : new AgentError('Ollama stopped answering. Check that it is still running, and that the model fits in your memory.'); }
    if (problem) throw new AgentError(/memory/i.test(problem) ? 'This model needs more memory than your PC has free. Choose a smaller one.' : `Ollama could not answer: ${problem.slice(0, 200)}`);
    const reply = said(text).trim();
    if (!reply) throw new AgentError('The local model gave no reply. Try again, or choose another model.');
    return reply;
  }

  /** Ollama only ever answers on this PC's own address, so nothing is sent over the network by Cobalt. */
  #fetch(path: string, body: object | null, timeout: number, signal?: AbortSignal, onLine?: (line: string) => void): Promise<string> {
    return new Promise((resolve, reject) => {
      const late = AbortSignal.timeout(timeout);
      const all = AbortSignal.any([late, this.#stop.signal, ...(signal ? [signal] : [])]);
      const fail = (error: Error) => reject(late.aborted && body ? new AgentError('The local model took longer than 15 minutes, so Cobalt stopped it. A smaller model answers faster.') : error);
      const call = request(new URL(path, this.#home), { method: body ? 'POST' : 'GET', signal: all, headers: body ? { 'content-type': 'application/json' } : {} }, (reply) => {
        let out = '';
        reply.setEncoding('utf8').on('data', (chunk: string) => {
          out += chunk;
          if (!onLine) return;
          const lines = out.split('\n');
          out = lines.pop() ?? '';
          for (const line of lines) if (line.trim()) onLine(line);
        });
        reply.once('end', () => { if (onLine && out.trim()) onLine(out); if (reply.statusCode === 200 || onLine) resolve(out); else reject(new Error(`status ${reply.statusCode}`)); });
        reply.once('error', fail);
      });
      call.once('error', fail);
      call.end(body ? JSON.stringify(body) : undefined);
    });
  }
}

/** The reply without a <think> part, also while that part is still being written. */
export function said(text: string): string {
  const from = /^\s*<think>/.exec(text);
  if (!from) return /^\s*<(t(h(i(nk?)?)?)?)?$/.test(text) ? '' : text;
  const end = text.indexOf('</think>');
  return end < 0 ? '' : text.slice(end + 8).trimStart();
}
