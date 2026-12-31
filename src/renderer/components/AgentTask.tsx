import type { ReactNode } from 'react';
import type { JOBS } from '../../shared/api.ts';
import { AGENT_IDS, AGENTS, type AgentId, type AgentView } from '../../shared/types.ts';
import { go, useAction, useCall } from '../lib.ts';
import { Robot } from './marks.tsx';

export interface AgentHere {
  id: AgentId;
  /** Its name, or a neutral one while none is connected. */
  name: string;
  ready: boolean;
  /** False until the first answer about who is connected. */
  checked: boolean;
  connected: AgentId[];
  view: AgentView | undefined;
  retry: () => void;
}

/** The agent that answers now: the chosen one, or another connected one while that is not there. */
export function useAgent(): AgentHere {
  const { data: settings } = useCall('settings.get');
  const { data, refetch } = useCall('agent.status');
  const chosen = settings?.agent ?? 'claude';
  const connected = data ? AGENT_IDS.filter((id) => data.all[id].status.state === 'ready') : [];
  const id = connected.includes(chosen) ? chosen : connected[0] ?? chosen;
  const ready = connected.includes(id);
  return { id, name: ready ? AGENTS[id].name : 'Your agent', ready, checked: Boolean(data), connected, view: data?.all[id], retry: () => void refetch() };
}

/** Who does the work: only the connected agents, to choose from on the spot. */
export function AgentPicker({ agent, disabled = false, plain = false }: { agent: AgentHere; disabled?: boolean; plain?: boolean }) {
  const update = useAction('settings.update');
  if (!agent.checked) return <span className="muted" role="status">Looking for your agents</span>;
  if (!agent.ready) return <span className="muted">{plain ? 'No agent connected' : <>This needs an agent. <a href="#/settings/apps">Choose one in Settings</a></>}</span>;
  return (
    <span className="agent-pick">
      <select aria-label="Agent" value={agent.id} disabled={disabled} onChange={(e) => { if (e.target.value === 'more') go('settings/apps'); else update.mutate({ agent: e.target.value as AgentId }); }}>
        {agent.connected.map((id) => <option key={id} value={id}>{AGENTS[id].choice}</option>)}
        {agent.connected.length < AGENT_IDS.length && <option value="more">Connect another</option>}
      </select>
      {!plain && <span className="muted">{agent.id === 'local' ? 'Runs on this PC, so it can take a while' : 'One call from your plan'}</span>}
    </span>
  );
}

/** What an agent is doing now, with a way to stop it. */
export function Busy({ job, children }: { job: (typeof JOBS)[number]; children: ReactNode }) {
  const stop = useAction('work.stop');
  return <div className="writing" role="status"><Robot size={64} busy /><p>{children}</p><button type="button" onClick={() => stop.mutate(job)}>Stop</button></div>;
}
