import type { ReactNode } from 'react';
import type { JOBS } from '../../shared/api.ts';
import { AGENTS, type AgentId, type AgentStatus } from '../../shared/types.ts';
import { useAction, useCall } from '../lib.ts';
import { Connect } from './Agents.tsx';
import { Robot } from './marks.tsx';

export interface AgentHere { id: AgentId; name: string; ready: boolean; status: AgentStatus | undefined; retry: () => void; /** Whose plan pays for it. */ cost: string }

/** The agent chosen in the panel or in Settings, for a page that asks it for something. */
export function useAgent(): AgentHere {
  const { data: settings } = useCall('settings.get');
  const id = settings?.agent ?? 'claude';
  const { data: view, refetch } = useCall('agent.status', id);
  const { name } = AGENTS[id];
  return { id, name, ready: view?.status.state === 'ready', status: view?.status, retry: () => void refetch(), cost: id === 'local' ? 'Written on this PC, which can take a while' : `Uses one call from your ${name} plan` };
}

/** How to connect it, when it is not. */
export const NeedsAgent = ({ agent }: { agent: AgentHere }) => (agent.status && agent.status.state !== 'ready' ? <Connect agent={agent.id} status={agent.status} onRetry={agent.retry} /> : null);

/** What an agent is doing now, with a way to stop it. */
export function Busy({ job, children }: { job: (typeof JOBS)[number]; children: ReactNode }) {
  const stop = useAction('work.stop');
  return <div className="writing" role="status"><Robot size={64} busy /><p>{children}</p><button type="button" onClick={() => stop.mutate(job)}>Stop</button></div>;
}
