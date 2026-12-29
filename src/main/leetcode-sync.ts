import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import { JSONRPCMessageSchema, type JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js';
import { app, utilityProcess, type UtilityProcess } from 'electron';
import type { AcceptedSubmission } from './services/leetcode.ts';
import type { LeetSync } from './services/online.ts';

const LIMIT = 45_000;
const PAGE = 100;
/** What the server needs to run on Windows and behind a proxy. Nothing else is passed on. */
const PASSED = ['SystemRoot', 'windir', 'TEMP', 'TMP', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'NODE_USE_ENV_PROXY', 'NODE_EXTRA_CA_CERTS'];

/** Carries messages over Electron's port, one line each, as the server expects. */
class PortTransport implements Transport {
  onclose?: () => void;
  onerror?: (error: Error) => void;
  onmessage?: (message: JSONRPCMessage) => void;
  readonly #child: UtilityProcess;
  #rest = '';
  /** The last thing the helper said about itself, which explains why it stopped. */
  said = '';
  constructor(child: UtilityProcess) { this.#child = child; }

  async start() {
    this.#child.on('message', (chunk: unknown) => {
      const lines = (this.#rest + String(chunk)).split('\n');
      this.#rest = lines.pop() ?? '';
      for (const line of lines) {
        if (line.startsWith('helper: ')) { this.said = line.slice(8, 308); continue; }
        try { const message = JSONRPCMessageSchema.safeParse(JSON.parse(line)); if (message.success) this.onmessage?.(message.data); } catch { /* Not a message. */ }
      }
    });
    this.#child.once('exit', () => this.onclose?.());
  }
  async send(message: JSONRPCMessage) { this.#child.postMessage(`${JSON.stringify(message)}\n`); }
  async close() { this.#child.kill(); }
}

/** Starts the server, asks for solved problems and stops it again. */
export const leetSync = async ({ user, cookie, signal }: Parameters<LeetSync>[0], replies?: string): ReturnType<LeetSync> => {
  const env = Object.fromEntries(PASSED.flatMap((name) => (process.env[name] ? [[name, process.env[name]!]] : [])));
  const child = utilityProcess.fork(join(app.getAppPath(), 'out/main/leetcode-server.js'), [], { serviceName: 'Cobalt LeetCode', stdio: 'ignore', env: { ...env, LEETCODE_SITE: 'global', ...(replies === undefined ? {} : { COBALT_REPLIES: replies }), ...(cookie ? { LEETCODE_SESSION: cookie } : {}) } });
  const client = new Client({ name: 'cobalt', version: '2' });
  const line = new PortTransport(child);
  let late = false;
  const why = () => (line.said ? ` It said: ${line.said}` : '');
  const stop = () => child.kill();
  const timer = setTimeout(() => { late = true; stop(); }, LIMIT);
  signal.addEventListener('abort', stop, { once: true });
  const ask = async (name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> => {
    const { content } = await client.callTool({ name, arguments: args }) as { content: { type: string; text?: string }[] };
    const reply = JSON.parse(content[0]?.text ?? '{}') as Record<string, unknown>;
    if (reply['error']) throw new Error(/not exist|not found|null/i.test(String(reply['message'])) ? `LeetCode has no user called ${user}.` : `LeetCode did not answer: ${String(reply['message'] ?? reply['error']).slice(0, 200)}`);
    return reply;
  };
  try {
    await client.connect(line);
    const recent = await ask('get_recent_ac_submissions', { username: user, limit: 20 });
    const found = [...accepted(recent['submissions'], user)];
    if (cookie) found.push(...await history(ask));
    return found.filter((s) => typeof s.titleSlug === 'string' && typeof s.title === 'string');
  } catch (error) {
    if (signal.aborted) throw new Error('Cancelled.');
    if (late || (error instanceof Error && /timed out/i.test(error.message))) throw new Error(`LeetCode took too long to answer.${why()}`);
    if (error instanceof Error && /Connection closed/i.test(error.message)) throw new Error(`The LeetCode helper stopped. Try again.${why()}`);
    throw error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
    await client.close().catch(() => {});
    child.kill();
  }
};

/** The server passes on LeetCode's whole reply, so the list sits inside it. */
export function accepted(reply: unknown, user: string): AcceptedSubmission[] {
  if (Array.isArray(reply)) return reply as AcceptedSubmission[];
  const list = (reply as { data?: { recentAcSubmissionList?: AcceptedSubmission[] | null } | null } | null)?.data?.recentAcSubmissionList;
  if (!list) throw new Error(`LeetCode has no user called ${user}, or the profile is private.`);
  return list;
}

/** Everything ever solved, which only the owner's cookie can show. */
async function history(ask: (name: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>): Promise<AcceptedSubmission[]> {
  const all: AcceptedSubmission[] = [];
  for (let offset = 0; offset < 5000; offset += PAGE) {
    const { questions } = await ask('get_problem_progress', { offset, limit: PAGE, questionStatus: 'SOLVED' });
    const page = (Array.isArray(questions) ? questions : (questions as { questions?: unknown[] } | null)?.questions ?? []) as { titleSlug: string; title: string; lastSubmittedAt?: string }[];
    all.push(...page.map((q) => ({ titleSlug: q.titleSlug, title: q.title, timestamp: q.lastSubmittedAt ? Date.parse(q.lastSubmittedAt) / 1000 : undefined })));
    if (page.length < PAGE) break;
  }
  return all;
}
