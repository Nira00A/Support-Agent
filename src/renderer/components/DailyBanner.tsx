import { useState } from 'react';
import { formatDay, localDay } from '../../shared/dates.ts';
import { content, useCall } from '../lib.ts';
import { Flame, Icon } from './marks.tsx';
import { Inline } from './ui.tsx';

export function DailyBanner({ hideable = true }: { hideable?: boolean }) {
  const { data: today } = useCall('today.get');
  const day = localDay();
  const [hidden, setHidden] = useState(() => hideable && localStorage.getItem('daily-hidden') === day);
  const daily = today?.items.find((i) => i.kind === 'daily');
  const question = daily && content().questions.get(daily.id);
  if (!daily || !question || hidden) return null;
  return (
    <section className="daily" aria-label="Question of the day">
      <span className="tile"><Flame /></span>
      <div><small>Daily question, {formatDay(day, { day: 'numeric', month: 'long' })}</small><h2><Inline text={question.title} /></h2></div>
      <div className="end">{daily.done ? <span className="good"><Icon name="check" />Answered</span> : <a className="button light" href={`#/question/${daily.id}`}>Answer</a>}{hideable && <button type="button" className="icon-button" aria-label="Hide for today" onClick={() => { localStorage.setItem('daily-hidden', day); setHidden(true); }}><Icon name="close" /></button>}</div>
    </section>
  );
}
