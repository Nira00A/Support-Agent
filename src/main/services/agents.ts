import { AGENT_IDS, type AgentId, type Settings } from '../../shared/types.ts';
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
  current(): Agent { return this.#all[this.#settings().agent]; }
  stop(): void { for (const id of AGENT_IDS) this.#all[id].stop(); }
}
