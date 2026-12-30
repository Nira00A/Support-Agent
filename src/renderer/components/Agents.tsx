import { AGENT_IDS, AGENTS, type AgentId, type AgentStatus, type AgentView, type Settings } from '../../shared/types.ts';
import { openLink, useAction } from '../lib.ts';

/** How each agent is set up on Windows. Signing in always happens in the agent's own program, never in Cobalt. */
const SETUP: Record<AgentId, { install: string; signIn: string; then: string; guide: string }> = {
  claude: { install: 'irm https://claude.ai/install.ps1 | iex', signIn: 'claude auth login', then: 'choose your Claude subscription', guide: 'https://docs.claude.com/en/docs/claude-code/setup' },
  gpt: { install: 'irm https://chatgpt.com/codex/install.ps1 | iex', signIn: 'codex login', then: 'sign in with ChatGPT', guide: 'https://developers.openai.com/codex/cli' },
  gemini: { install: 'irm https://antigravity.google/cli/install.ps1 | iex', signIn: 'agy', then: 'sign in with Google', guide: 'https://antigravity.google/docs' },
  local: { install: 'winget install Ollama.Ollama', signIn: 'ollama pull deepseek-r1:8b', then: 'wait for the 5 GB download', guide: 'https://ollama.com/library/deepseek-r1' },
};

export function Connect({ agent, status, onRetry }: { agent: AgentId; status: Exclude<AgentStatus, { state: 'ready' }>; onRetry: () => void }) {
  const pick = useAction('agent.pick', onRetry);
  const { install, signIn, then, guide } = SETUP[agent];
  const { state, message } = status;
  const missing = state === 'missing';
  return (
    <div className="notice">
      <p><b>{message}</b></p>
      {missing && <><p>{agent === 'local' ? 'If Ollama is installed, open it. If not, install it in PowerShell:' : `Install ${AGENTS[agent].program} in PowerShell:`}</p><pre>{install}</pre></>}
      {state !== 'error' && <p>{missing ? 'Then run' : 'Open PowerShell and run'} <code>{signIn}</code> and {then}.{agent === 'local' && ' Any other model from Ollama works too.'}</p>}
      <div className="actions"><button type="button" className="primary" onClick={onRetry}>Check again</button><button type="button" onClick={() => openLink(guide)}>Setup guide</button>{missing && agent !== 'local' && <button type="button" className="quiet" onClick={() => pick.mutate(agent)}>Find it myself</button>}</div>
    </div>
  );
}

export function AgentSelect({ settings, disabled }: { settings: Settings; disabled?: boolean }) {
  const update = useAction('settings.update');
  return <select aria-label="Agent" value={settings.agent} disabled={disabled} onChange={(e) => update.mutate({ agent: e.target.value as AgentId })}>{AGENT_IDS.map((id) => <option key={id} value={id}>{AGENTS[id].choice}</option>)}</select>;
}

export function ModelSelect({ agent, settings, status, disabled }: { agent: AgentId; settings: Settings; status: AgentStatus | undefined; disabled?: boolean }) {
  const update = useAction('settings.update');
  if (status?.state !== 'ready' || status.models.length === 0) return null;
  const chosen = settings.agentModel[agent] ?? '';
  const first = agent === 'local' ? status.models.find((m) => !m.cloud) : undefined;
  return (
    <select aria-label={`Model for ${AGENTS[agent].choice}`} value={chosen} disabled={disabled} onChange={(e) => update.mutate({ agentModel: { ...settings.agentModel, [agent]: e.target.value } })}>
      <option value="">{agent === 'local' ? (first ? `Automatic (${first.name})` : 'Choose a model') : 'Automatic model'}</option>
      {status.models.map((m) => <option key={m.id} value={m.id}>{m.name}{m.cloud ? ', on Ollama servers' : ''}</option>)}
      {chosen && !status.models.some((m) => m.id === chosen) && <option value={chosen}>{chosen}, not offered now</option>}
    </select>
  );
}

/** One line on whose plan pays for the answers. */
export function planLine(agent: AgentId, view: AgentView | null | undefined): string {
  if (!view) return 'Checking';
  if (view.status.state !== 'ready') return 'Not connected';
  if (agent === 'local') return 'On this PC';
  return `Your ${view.status.plan || AGENTS[agent].name} ${agent === 'gemini' ? 'account' : 'plan'}${view.usage ? `, ${Math.round(view.usage.percent)}% used` : ''}`;
}

/** Where the text goes that this agent reads. */
export function whoReads(agent: AgentId, settings: Settings, status: AgentStatus | undefined): string {
  if (agent !== 'local') return `What it reads goes to ${AGENTS[agent].company} under your own account.`;
  const cloud = status?.state === 'ready' && status.models.find((m) => m.id === settings.agentModel.local)?.cloud;
  return cloud ? 'The model you chose runs on Ollama\'s servers, so what it reads goes there.' : 'It runs on this PC, so what it reads stays here.';
}
