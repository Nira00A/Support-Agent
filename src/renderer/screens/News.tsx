import { useDeferredValue } from 'react';
import { formatDay, localDay } from '../../shared/dates.ts';
import type { Article } from '../../shared/types.ts';
import { Icon } from '../components/marks.tsx';
import { NotePanel } from '../components/NotePanel.tsx';
import { Empty, PageHead, StarButton } from '../components/ui.tsx';
import { ago, content, openLink, plural, useAction, useCall, useKept } from '../lib.ts';

const clock = (at: string) => new Date(at).toLocaleString('en-GB', { weekday: 'long', hour: '2-digit', minute: '2-digit' });

export function News({ day }: { day: string }) {
  const { data: state } = useCall('news.state');
  const [query, setQuery] = useKept('news-search', '');
  const wanted = useDeferredValue(query.trim());
  const { data: found } = useCall('news.search', wanted);
  const refresh = useAction('news.refresh');
  const shown = day || state?.days[0]?.day || '';
  if (!state) return null;
  const busy = state.running || refresh.isPending;
  return (
    <div className="page">
      <PageHead title="News" detail={busy ? 'Fetching the latest' : state.sync.succeededAt ? `Updated ${ago(state.sync.succeededAt)}${state.nextAt ? `, next update after ${clock(state.nextAt)}` : ', automatic updates are off'}` : 'Updates once every 24 hours, when you open Cobalt'}>
        <button type="button" disabled={busy} onClick={() => refresh.mutate(undefined)}><Icon name="refresh" />{busy ? 'Updating' : 'Update now'}</button>
      </PageHead>
      {state.sync.error && <p className="notice">The last update failed: {state.sync.error} {state.days.length > 0 && 'Saved editions are still here.'} Cobalt tries again by itself.</p>}
      <div className="news">
        <nav aria-label="Editions">
          <input type="search" aria-label="Search the library" value={query} placeholder="Search the library" onChange={(e) => setQuery(e.target.value)} />
          <ul>{state.days.map((d) => <li key={d.day}><a href={`#/news/${d.day}`} aria-current={!wanted && d.day === shown ? 'true' : undefined} onClick={() => setQuery('')}><span>{d.day === localDay() ? 'Today' : formatDay(d.day, { day: 'numeric', month: 'short', ...(d.day.slice(0, 4) === localDay().slice(0, 4) ? {} : { year: 'numeric' }) })}</span><span className="muted">{d.count}</span></a></li>)}</ul>
        </nav>
        {wanted ? <section>{found?.length ? found.map((a) => <Item key={a.id} a={a} dated />) : <Empty>Nothing in the library matches.</Empty>}</section>
          : shown ? <EditionView key={shown} day={shown} /> : <Empty>{busy ? 'The first edition is on its way.' : 'No edition yet. Check your internet connection, then use "Update now".'}</Empty>}
      </div>
    </div>
  );
}

function EditionView({ day }: { day: string }) {
  const { data: edition } = useCall('news.edition', day);
  const { data: settings } = useCall('settings.get');
  if (edition === undefined || !settings) return null;
  if (!edition) return <Empty>There is no edition for this day.</Empty>;
  return (
    <section>
      <h2>{formatDay(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</h2>
      {edition.summary ? <div className="card digest"><b>The day in short, by Claude</b><p>{edition.summary}</p></div> : settings.newsSummaries && day === localDay() && <p className="muted">Claude's summary arrives shortly after the stories, if Claude Code is connected.</p>}
      {edition.articles.map((a) => <Item key={a.id} a={a} />)}
      {edition.failed.length > 0 && <p className="hint">Did not answer that day: {edition.failed.join(', ')}.</p>}
    </section>
  );
}

function Item({ a, dated = false }: { a: Article; dated?: boolean }) {
  return (
    <article className="story">
      <h3><a href={`#/article/${a.id}`}>{a.title}</a></h3>
      <p>{a.summary || a.excerpt}</p>
      <footer><span className="muted">{a.source}{dated && `, ${formatDay(a.day, { day: 'numeric', month: 'short', year: 'numeric' })}`}</span><button type="button" className="chip" onClick={() => openLink(a.url)}>Read it<Icon name="out" size={12} /></button><a className="chip" href={`#/article/${a.id}`}>Notes</a>{a.lessons.map((l) => content().lessons.get(l)).filter((l) => l !== undefined).map((l) => <a key={l.id} className="chip" href={`#/lesson/${l.id}`}>{l.title}</a>)}<StarButton quiet kind="article" id={a.id} /></footer>
    </article>
  );
}

export function ArticleScreen({ id }: { id: string }) {
  const { data: a, error } = useCall('news.article', id);
  if (error) return <div className="page"><PageHead title="Not found" back="news" detail={error.message} /></div>;
  if (!a) return null;
  const lessons = a.lessons.map((l) => content().lessons.get(l)).filter((l) => l !== undefined);
  return (
    <div className="page">
      <PageHead title={a.title} back={`news/${a.day}`} detail={`${a.source}, ${formatDay(a.day, { day: 'numeric', month: 'long', year: 'numeric' })}`}><StarButton kind="article" id={id} /><button type="button" className="primary" onClick={() => openLink(a.url)}><Icon name="out" />Read it</button></PageHead>
      <div className="with-note">
        <div className="stack">
          {a.summary && <div className="card digest"><b>In short, by Claude</b><p>{a.summary}</p></div>}
          {a.body || a.excerpt ? <div className="article-text">{(a.body || a.excerpt).split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}</div> : <Empty>The source gave no text for this one.</Empty>}
          {lessons.length > 0 && <section><h2>{plural(lessons.length, 'lesson')} it touches</h2><ul className="rows">{lessons.map((l) => <li key={l.id}><a href={`#/lesson/${l.id}`}><span>{l.title}</span></a></li>)}</ul></section>}
          <p className="hint">Star it or write a note to keep the full text. Otherwise only the summary stays after 30 days.</p>
        </div>
        <NotePanel item={`article/${id}`} title={a.title} />
      </div>
    </div>
  );
}
