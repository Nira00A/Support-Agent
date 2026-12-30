import { SENIORITY_NAMES, type Seniority } from '../../shared/career.ts';
import { Score } from '../components/Result.tsx';
import { Meter, PageHead } from '../components/ui.tsx';
import { content, useCall, useKept } from '../lib.ts';

const MEANING: [number, string][] = [[80, 'Apply now. Keep the interviews fresh.'], [60, 'Start applying while you close the gaps.'], [35, 'The base is there. Mock interviews will move it most.'], [0, 'Keep building. The list below shows what counts.']];

export function ReadinessScreen() {
  const { data: settings } = useCall('settings.get');
  const [chosen, setRole] = useKept('readiness-role', '');
  const role = chosen || settings?.role || 'applied-ai-engineer';
  const { data } = useCall('readiness.get', role);
  const [level, setLevel] = useKept<Seniority>('seniority', 'mid');
  if (!settings || !data) return null;
  const shown = data.find((r) => r.seniority === level)!;
  const best = shown.parts.filter((p) => p.next && p.value < 1).sort((a, b) => b.weight * (1 - b.value) - a.weight * (1 - a.value));
  return (
    <div className="page">
      <PageHead title="Readiness" detail="Counted from what you did here, not guessed. Every part shows where its number comes from.">
        <select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value)}>{content().index.roles.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</select>
      </PageHead>
      <div className="levels" role="radiogroup" aria-label="Level">
        {data.map((r) => (
          <button key={r.seniority} type="button" role="radio" aria-checked={r.seniority === level} onClick={() => setLevel(r.seniority)}>
            <Score value={r.score} size={88} label={SENIORITY_NAMES[r.seniority]} />
            <span><b>{SENIORITY_NAMES[r.seniority]}</b><small>{MEANING.find(([from]) => r.score >= from)![1]}</small></span>
          </button>
        ))}
      </div>
      {shown.thin && <p className="notice">There is little to go on yet. The numbers start to mean something after ten answered questions or one scored mock interview.</p>}
      <div className="with-side wide-side">
        <section className="card">
          <h2>What the {SENIORITY_NAMES[level].toLowerCase()} score is made of</h2>
          <table className="parts">
            <thead><tr><th>Part</th><th>So far</th><th>Points</th></tr></thead>
            <tbody>
              {shown.parts.map((p) => (
                <tr key={p.id}>
                  <th scope="row">{p.title}</th>
                  <td><Meter value={p.value} color={p.value >= 0.8 ? 'green' : 'blue'} label={p.title} /><small>{p.detail}</small></td>
                  <td>{Math.round(p.weight * p.value)} of {p.weight}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <aside className="card">
          <h2>What moves it most</h2>
          <ol className="plain moves">{best.slice(0, 4).map((p) => <li key={p.id}><a href={`#/${p.next!.route}`}><span>{p.next!.text}</span><small>Up to {Math.round(p.weight * (1 - p.value))} more points from {p.title.toLowerCase()}</small></a></li>)}</ol>
          {best.length === 0 && <p className="muted">Everything is covered. Book the interview.</p>}
        </aside>
      </div>
      <p className="hint after">Companies decide differently, so read this as a guide and not as a promise. A round at a higher level counts for the levels below it.</p>
    </div>
  );
}
