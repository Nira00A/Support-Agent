import type { Assessment } from '../../shared/career.ts';
import { content, plural } from '../lib.ts';
import { Meter } from './ui.tsx';

export const toneOf = (total: number) => (total >= 65 ? 'green' : total >= 45 ? 'gold' : 'red');

/** A number out of 100 inside an arc that fills once. */
export function Score({ value, size = 116, label }: { value: number; size?: number; label: string }) {
  return (
    <span className={`score ${toneOf(value)}`} role="img" aria-label={`${label}: ${value} of 100`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="44" /><circle cx="50" cy="50" r="44" pathLength="100" strokeDasharray={`${value} 100`} /></svg>
      <b style={{ fontSize: size * 0.3 }}>{value}</b>
    </span>
  );
}

/** How a round or an assignment went, and what to do about it. */
export function Result({ result }: { result: Assessment }) {
  return (
    <div className="stack">
      <section className="card verdict">
        <Score value={result.total} label="Score" />
        <div><h2>{result.verdict}</h2><p>{result.summary}</p></div>
      </section>
      <section className="card">
        <h2>By area</h2>
        <ul className="areas">{result.areas.map((a) => <li key={a.area}><span>{a.area}</span><Meter value={a.score / 5} color={a.score >= 4 ? 'green' : a.score === 3 ? 'gold' : 'red'} label={a.area} /><b>{a.score} of 5</b><p>{a.why}</p></li>)}</ul>
      </section>
      <div className="pair">
        <section className="card"><h2>Keep doing</h2>{result.good.length ? <ul className="bullets">{result.good.map((g) => <li key={g}>{g}</li>)}</ul> : <p className="muted">Nothing stood out this time.</p>}</section>
        <section className="card">
          <h2>Work on</h2>
          {result.gaps.length === 0 ? <p className="muted">No gaps were found.</p> : <>
            <ul className="bullets">{result.gaps.map((g) => <li key={g.title}><b>{g.title}</b> <span className="muted">{content().index.topics.find((t) => t.id === g.topic)?.title}</span><br />{g.detail}</li>)}</ul>
            <p className="hint">{plural(result.gaps.length, 'gap')} added to your <a href="#/mistakes/open">mistake notebook</a>, to come back tomorrow.</p>
          </>}
        </section>
      </div>
      {result.questions && result.questions.length > 0 && <section className="card"><h2>They would ask you</h2><ol className="bullets">{result.questions.map((q) => <li key={q}>{q}</li>)}</ol></section>}
      {result.next && <p className="notice next"><b>Next:</b> {result.next}</p>}
    </div>
  );
}
