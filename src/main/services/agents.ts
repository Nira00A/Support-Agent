import { AGENT_IDS, type AgentId, type AgentStatus, type Settings } from '../../shared/types.ts';
import { ClaudeCode } from './claude.ts';
import type { Agent } from './cli.ts';
import { Codex } from './codex.ts';
import { Gemini } from './gemini.ts';
import { Ollama } from './ollama.ts';

export interface AgentsParts {
  settings: () => Settings;
  log: (agent: AgentId, kind: string, ok: boolean) => void;
  /** Programs that tests put in place of the real ones. */
  stand?: { claude?: string | undefined; gpt?: string | undefined; gemini?: string | undefined; local?: string | undefined };
  env?: NodeJS.ProcessEnv;
}

/** Everybody who can answer, and the one the owner chose. */
export class Agents {
  readonly #all: Record<AgentId, Agent>;
  readonly #settings: () => Settings;
  /** How each one was when it was last asked. */
  readonly #known: Partial<Record<AgentId, AgentStatus>> = {};

  constructor({ settings, log, stand = {}, env }: AgentsParts) {
    this.#settings = settings;
    const parts = (id: AgentId) => ({ log: (kind: string, ok: boolean) => log(id, kind, ok), model: () => settings().agentModel[id] ?? '', ...(env ? { env } : {}) });
    this.#all = {
      claude: new ClaudeCode({ ...parts('claude'), chosen: () => stand.claude ?? settings().claudePath }),
      gpt: new Codex({ ...parts('gpt'), chosen: () => stand.gpt ?? settings().gptPath }),
      gemini: new Gemini({ ...parts('gemini'), chosen: () => stand.gemini ?? settings().geminiPath }),
      local: new Ollama({ ...parts('local'), home: stand.local }),
    };
  }

  get(id: AgentId): Agent { return this.#all[id]; }
  async status(id: AgentId): Promise<AgentStatus> { return this.#known[id] = await this.#all[id].status(); }

  /** The chosen agent. While that one is known not to be connected, one that is takes its place. */
  current(): Agent {
    const { agent } = this.#settings();
    const ready = (id: AgentId) => this.#known[id]?.state === 'ready';
    return this.#all[!this.#known[agent] || ready(agent) ? agent : AGENT_IDS.find(ready) ?? agent];
  }

  /** Somebody who can work now, or nobody. For work that nobody asked for, so that it can wait in silence. */
  async ready(): Promise<Agent | null> {
    const { agent } = this.#settings();
    if ((await this.status(agent)).state !== 'ready') await Promise.all(AGENT_IDS.filter((id) => id !== agent).map((id) => this.status(id)));
    const found = this.current();
    return this.#known[found.id]?.state === 'ready' ? found : null;
  }
  stop(): void { for (const id of AGENT_IDS) this.#all[id].stop(); }
}
