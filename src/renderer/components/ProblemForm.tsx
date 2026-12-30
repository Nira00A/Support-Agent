import { useState } from 'react';
import { AGENTS, PROBLEM_KINDS, type Level, type ProblemKind } from '../../shared/types.ts';
import { plural, toast, useAction, useCall } from '../lib.ts';
import { Connect } from './Agents.tsx';
import { Added } from './Dock.tsx';
import { Robot } from './marks.tsx';
import { Choice, Dialog } from './ui.tsx';

const KIND_NAMES: Record<ProblemKind | 'any', string> = { any: 'Any kind', concept: 'Concept', design: 'Design', debug: 'Debugging', tradeoff: 'Trade-off', estimate: 'Estimate', coding: 'Coding, solved in the editor' };

/** Asks the chosen agent for new problems. They are checked before they join Practice. */
export function ProblemForm({ onClose, lesson }: { onClose: () => void; lesson?: { id: string; title: string } }) {
  const [about, setAbout] = useState('');
  const [kind, setKind] = useState<ProblemKind | 'any'>('any');
  const [level, setLevel] = useState<Level | 0>(0);
  const [count, setCount] = useState(5);
  const { data: settings } = useCall('settings.get');
  const agent = settings?.agent ?? 'claude';
  const { data: view, refetch } = useCall('agent.status', agent);
  const write = useAction('problems.write', (r) => toast(`${plural(r.added.length, 'problem')} added to Practice`));
  const stop = useAction('problems.stop');
  const close = () => { if (write.isPending) stop.mutate(undefined); onClose(); };
  const state = view?.status;

  return (
    <Dialog title={lesson ? `More questions on ${lesson.title}` : 'New problems'} onClose={close}>
      {write.data ? (
        <><Added ids={write.data.added} />{write.data.refused > 0 && <p className="muted">{write.data.refused} left out, because they were incomplete or already there.</p>}<div className="actions"><button type="button" className="primary" onClick={onClose}>Done</button><button type="button" onClick={() => write.reset()}>Write more</button></div></>
      ) : write.isPending ? (
        <div className="writing"><Robot size={64} busy /><p>{AGENTS[agent].name} is writing {plural(count, 'problem')}. This can take a few minutes, and you can keep this open or stop it.</p><button type="button" onClick={() => stop.mutate(undefined)}>Stop</button></div>
      ) : (
        <form className="fields" onSubmit={(e) => { e.preventDefault(); write.mutate({ about: about.trim(), kind, level, count, ...(lesson ? { lesson: lesson.id } : {}) }); }}>
          {state && state.state !== 'ready' && <Connect agent={agent} status={state} onRetry={() => void refetch()} />}
          <label>{lesson ? 'Anything to focus on? (optional)' : 'What about?'}<input autoFocus required={!lesson} value={about} placeholder={lesson ? 'Edge cases, production incidents' : 'Hard RAG debugging, vector index trade-offs'} onChange={(e) => setAbout(e.target.value)} /></label>
          <label>Kind<select value={kind} onChange={(e) => setKind(e.target.value as ProblemKind | 'any')}>{(['any', ...PROBLEM_KINDS] as const).map((k) => <option key={k} value={k}>{KIND_NAMES[k]}</option>)}</select></label>
          <div><span className="label">Difficulty</span><Choice label="Difficulty" value={level} options={[{ value: 0, label: 'Mixed' }, { value: 1, label: 'Easy' }, { value: 2, label: 'Medium' }, { value: 3, label: 'Hard' }, { value: 4, label: 'Expert' }]} onChange={(l) => setLevel(l as Level | 0)} /></div>
          <div><span className="label">How many</span><Choice label="How many" value={count} options={[1, 3, 5, 10].map((n) => ({ value: n, label: String(n) }))} onChange={setCount} /></div>
          <div className="actions"><button type="submit" className="primary" disabled={state?.state !== 'ready' || (!lesson && !about.trim())}>Write {plural(count, 'problem')}</button><span className="muted">{agent === 'local' ? 'Written on this PC, which can take a while' : `Uses one call from your ${AGENTS[agent].name} plan`}</span></div>
        </form>
      )}
    </Dialog>
  );
}
