import type { LessonMeta } from '../../shared/types.ts';
import { useKey } from '../lib.ts';
import { Star } from './ui.tsx';

/** Two stars are enough to go on. The pointer hops from this lesson to the next one, which was never locked. */
export function MoveOn({ to, stars, of, onStay }: { to: LessonMeta; stars: number; of: number; onStay: () => void }) {
  useKey((e) => e.key === 'Escape' && !document.querySelector('dialog[open]'), onStay);
  return (
    <section className="move-on" role="status" aria-label="You can move on">
      <div className="hop" aria-hidden="true">
        <span className="hop-key done"><span className="stars">{Array.from({ length: of }, (_, i) => <Star key={i} on={i < stars} />)}</span></span>
        <svg viewBox="0 0 120 40" width="120" height="40"><path pathLength="1" d="M4 30 C 40 -6, 80 -6, 116 30" /></svg>
        <i className="hop-ball" />
        <span className="hop-key next" />
      </div>
      <div className="hop-text"><h2>{stars} of {of} stars. You can move on.</h2><p>Next: <b>{to.title}</b></p></div>
      <div className="actions"><a className="button primary" href={`#/lesson/${to.id}`}>Go to the next lesson</a><button type="button" onClick={onStay}>{stars < of ? 'Stay for the last star' : 'Stay here'}</button></div>
    </section>
  );
}
