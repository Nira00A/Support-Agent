import { useMemo, useState } from 'react';
import { formatDay } from '../../shared/dates.ts';
import type { LeetProblem, LeetState } from '../../shared/types.ts';
import { Icon } from '../components/marks.tsx';
import { NotePanel } from '../components/NotePanel.tsx';
import { SideColumn } from '../components/SideColumn.tsx';
import { Confirm, Dialog, Empty, Meter, PageHead, Pill } from '../components/ui.tsx';
import { ago, goBack, openLink, plural, toast, useAction, useCall, useKept } from '../lib.ts';

const urlOf = (slug: string) => `https://leetcode.com/problems/${slug}/`;
const LISTS = [{ id: 'nc150', title: 'NeetCode 150' }, { id: 'blind75', title: 'Blind 75' }, { id: 'all', title: 'NeetCode 450' }] as const;

export function LeetCode() {
  const { data: problems } = useCall('leetcode.problems');
  const { data: state } = useCall('leetcode.state');
  const [chosen, setChosen] = useKept('leet-list', 'nc150');
  const [open, setOpen] = useKept<string[]>('leet-open', []);
  const [query, setQuery] = useKept('leet-search', '');
  const [editing, setEditing] = useState<{ id?: number; title: string; slugs: string[] } | null>(null);
  const sync = useAction('leetcode.sync', (s) => toast(s.sync.error || 'LeetCode is up to date', s.sync.error ? 'error' : 'info'));
  const solved = useMemo(() => new Set(state?.solved.map((s) => s.slug)), [state]);
  if (!problems || !state) return null;
  const own = state.lists.find((l) => `list-${l.id}` === chosen);
  const inList = problems.filter((p) => (own ? own.slugs.includes(p.slug) : chosen === 'nc150' ? p.nc150 : chosen === 'blind75' ? p.blind75 : true));
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const list = words.length ? inList.filter((p) => words.every((w) => p.title.toLowerCase().includes(w) || p.pattern.toLowerCase().includes(w) || String(p.number) === w)) : inList;
  const patterns = [...new Set(list.map((p) => p.pattern))].map((name) => ({ name, items: list.filter((p) => p.pattern === name) }));
  const done = inList.filter((p) => solved.has(p.slug)).length;
  const next = inList.find((p) => !solved.has(p.slug) && !p.premium);

  return (
    <div className="page">
      <PageHead title="LeetCode" detail={`${done} of ${inList.length} solved in ${own?.title ?? LISTS.find((l) => l.id === chosen)?.title ?? 'this list'}`}>
        {state.user ? <><span className={state.sync.error ? 'late' : 'muted'} title={state.sync.error || undefined}>{state.sync.error ? 'Last sync failed' : `Synced ${ago(state.sync.succeededAt)}`}</span><button type="button" disabled={sync.isPending} onClick={() => sync.mutate(undefined)}><Icon name="refresh" />{sync.isPending ? 'Syncing' : 'Sync now'}</button></>
          : <a className="button primary" href="#/settings/apps">Connect LeetCode</a>}
      </PageHead>
      <div className="with-side">
        <div className="stack">
          <div className="card filters">
            <div className="chips">{[...LISTS, ...state.lists.map((l) => ({ id: `list-${l.id}`, title: l.title }))].map((l) => <button key={l.id} type="button" className="chip" aria-pressed={chosen === l.id} onClick={() => setChosen(l.id)}>{l.title}</button>)}<button type="button" className="chip" onClick={() => setEditing({ title: '', slugs: [] })}><Icon name="plus" size={13} />New list</button></div>
            <div><input type="search" aria-label="Search problems" value={query} placeholder="Search by name, pattern or number" onChange={(e) => setQuery(e.target.value)} />{own && <button type="button" onClick={() => setEditing(own)}>Edit list</button>}{next && <a className="button light" href={`#/leetcode/${next.slug}`}>Next problem</a>}</div>
          </div>
          {state.due.length > 0 && <p className="notice">{plural(state.due.length, 'problem')} due to be solved again. <a href="#/practice/reviews">Open reviews</a></p>}
          {inList.length === 0 && <Empty>This list is empty. Use "Edit list" to add problems.</Empty>}
          {inList.length > 0 && list.length === 0 && <Empty>No problem matches.</Empty>}
          {patterns.map(({ name, items }) => {
            const n = items.filter((p) => solved.has(p.slug)).length;
            const shown = words.length > 0 || open.includes(name);
            return (
              <section key={name} className="pattern">
                <button type="button" aria-expanded={shown} onClick={() => setOpen(open.includes(name) ? open.filter((o) => o !== name) : [...open, name])}><b>{name}</b><Meter value={n / items.length} color="green" label={name} /><span className="muted">{n} / {items.length}</span><Icon name="right" /></button>
                {shown && <ProblemRows items={items} solved={solved} />}
              </section>
            );
          })}
          <p className="hint">Lists come from <button type="button" className="link" onClick={() => openLink('https://github.com/neetcode-gh/leetcode')}>NeetCode</button>, under the MIT licence. Problems open on LeetCode.</p>
        </div>
        <SideColumn />
      </div>
      {editing && <ListEditor value={editing} problems={problems} onClose={() => setEditing(null)} onRemoved={() => { setChosen('nc150'); setEditing(null); }} onSaved={(id) => { setChosen(`list-${id}`); setEditing(null); }} />}
    </div>
  );
}

function ProblemRows({ items, solved }: { items: LeetProblem[]; solved: Set<string> }) {
  const mark = useAction('leetcode.mark');
  return (
    <ul className="rows">
      {items.map((p) => (
        <li key={p.slug}><input type="checkbox" checked={solved.has(p.slug)} aria-label={`${p.title} solved`} onChange={(e) => mark.mutate({ slug: p.slug, done: e.target.checked })} />
          <a href={`#/leetcode/${p.slug}`}><span>{p.number}. {p.title}</span>{p.premium && <span className="muted">Premium</span>}<Pill level={p.difficulty} /></a>
          <button type="button" className="icon-button" aria-label={`Open ${p.title} on LeetCode`} title="Open on LeetCode" onClick={() => openLink(urlOf(p.slug))}><Icon name="out" size={14} /></button></li>
      ))}
    </ul>
  );
}

function ListEditor({ value, problems, onClose, onSaved, onRemoved }: { value: { id?: number; title: string; slugs: string[] }; problems: LeetProblem[]; onClose: () => void; onSaved: (id: number) => void; onRemoved: () => void }) {
  const [title, setTitle] = useState(value.title);
  const [slugs, setSlugs] = useState(value.slugs);
  const [text, setText] = useState('');
  const [removing, setRemoving] = useState(false);
  const save = useAction('leetcode.saveList', onSaved);
  const remove = useAction('leetcode.removeList', onRemoved);
  // Links or names, one on each line, so a list from anywhere can be pasted.
  const found = text.split(/\n/).map((line) => line.trim()).filter(Boolean).flatMap((line) => {
    const slug = line.match(/leetcode\.com\/problems\/([a-z0-9-]+)/)?.[1];
    if (slug) return [slug];
    const plain = line.replace(/^\d+[.)]\s*/, '').toLowerCase();
    const hit = problems.find((p) => p.title.toLowerCase() === plain || String(p.number) === line);
    return hit ? [hit.slug] : [];
  });
  const hits = text && !text.includes('\n') && !found.length ? problems.filter((p) => p.title.toLowerCase().includes(text.toLowerCase())).slice(0, 8) : [];
  if (removing) return <Confirm title={`Delete ${value.title}?`} text="Solved problems stay solved." action="Delete list" onConfirm={() => remove.mutate(value.id!)} onClose={() => setRemoving(false)} />;
  const merge = (more: string[]) => { setSlugs([...new Set([...slugs, ...more])]); setText(''); };
  return (
    <Dialog title={value.id ? 'Edit list' : 'New list'} onClose={onClose} wide>
      <form className="fields" onSubmit={(e) => { e.preventDefault(); save.mutate({ ...(value.id ? { id: value.id } : {}), title, slugs: [...new Set([...slugs, ...found])] }); }}>
        <label>Name<input autoFocus required value={title} placeholder="Grind 75" onChange={(e) => setTitle(e.target.value)} /></label>
        <label>Add problems<textarea value={text} placeholder="Type a name, or paste LeetCode links or names, one on each line" onChange={(e) => setText(e.target.value)} /></label>
        {found.length > 0 && <div className="actions"><button type="button" onClick={() => merge(found)}>Add {plural(found.length, 'problem')}</button></div>}
        {hits.length > 0 && <ul className="rows">{hits.map((p) => <li key={p.slug}><span>{p.title}</span><Pill level={p.difficulty} /><button type="button" onClick={() => merge([p.slug])}>Add</button></li>)}</ul>}
        {slugs.length > 0 && <div className="chips">{slugs.map((s) => <button key={s} type="button" className="chip" aria-label={`Remove ${s}`} onClick={() => setSlugs(slugs.filter((x) => x !== s))}>{problems.find((p) => p.slug === s)?.title ?? s}<Icon name="close" size={11} /></button>)}</div>}
        <div className="actions"><button type="submit" className="primary" disabled={!title.trim()}>Save list</button>{value.id && <button type="button" className="quiet push" onClick={() => setRemoving(true)}>Delete list</button>}</div>
      </form>
    </Dialog>
  );
}

export function LeetProblemScreen({ slug }: { slug: string }) {
  const { data: problems } = useCall('leetcode.problems');
  const { data: state } = useCall('leetcode.state');
  if (!problems || !state) return null;
  const solve = state.solved.find((s) => s.slug === slug);
  const problem = problems.find((p) => p.slug === slug);
  if (!problem && !solve) return <div className="page"><PageHead title="Not found" back="leetcode" detail="That problem is in none of your lists." /></div>;
  return <Problem slug={slug} title={problem?.title ?? solve!.title} problem={problem} solve={solve} state={state} siblings={problem ? problems.filter((p) => p.pattern === problem.pattern && p.nc150) : []} />;
}

function Problem({ slug, title, problem, solve, state, siblings }: { slug: string; title: string; problem: LeetProblem | undefined; solve: LeetState['solved'][number] | undefined; state: LeetState; siblings: LeetProblem[] }) {
  const mark = useAction('leetcode.mark');
  const review = useAction('leetcode.review', () => { toast('Review saved'); goBack('leetcode'); });
  const save = useAction('leetcode.saveList', () => toast('List updated'));
  const solved = new Set(state.solved.map((s) => s.slug));
  const due = state.due.includes(slug);
  return (
    <div className="page">
      <PageHead title={title} back="leetcode">
        {state.lists.length > 0 && <select aria-label="Add to list" value="" onChange={(e) => { const l = state.lists.find((x) => x.id === Number(e.target.value)); if (l) save.mutate({ ...l, slugs: [...l.slugs, slug] }); }}><option value="">Add to list</option>{state.lists.map((l) => <option key={l.id} value={l.id} disabled={l.slugs.includes(slug)}>{l.title}</option>)}</select>}
        <button type="button" className="primary" onClick={() => openLink(urlOf(slug))}><Icon name="out" />Open on LeetCode</button>
      </PageHead>
      <div className="with-note">
        <div className="stack">
          {problem && <p className="facts"><Pill level={problem.difficulty} /><span>{problem.pattern}</span><span>Number {problem.number}</span>{problem.nc150 && <span>NeetCode 150</span>}{problem.blind75 && <span>Blind 75</span>}{problem.premium && <span>Needs LeetCode Premium</span>}</p>}
          <section className="card">
            <h2>{solve ? `Solved on ${formatDay(solve.day, { day: 'numeric', month: 'long' })}` : 'Not solved yet'}</h2>
            <p className="muted">{solve ? (solve.byHand ? 'You marked this one yourself.' : 'LeetCode reported this one.') : state.user ? 'Once LeetCode accepts your answer, Cobalt notices at the next sync.' : 'Mark it here once LeetCode accepts your answer, or connect LeetCode and Cobalt notices by itself.'}</p>
            <div className="actions"><button type="button" onClick={() => mark.mutate({ slug, done: !solve })} disabled={Boolean(solve && !solve.byHand)}>{solve ? 'Mark as not solved' : 'Mark as solved'}</button>{!state.user && <a href="#/settings/apps">Connect LeetCode</a>}</div>
          </section>
          {solve && (
            <section className="card">
              <h2>{due ? 'Due today: how well did it go this time?' : 'How well do you know it?'}</h2>
              <p className="muted">Shaky or missed problems come back sooner.</p>
              <div className="ratings">{([['missed', 'Missed it'], ['shaky', 'Shaky'], ['solid', 'Solid']] as const).map(([r, label]) => <button key={r} type="button" className={r} onClick={() => review.mutate({ slug, rating: r })}>{label}</button>)}</div>
            </section>
          )}
          {problem && siblings.length > 1 && <section className="card"><h2>{problem.pattern} in NeetCode 150</h2><ul className="rows">{siblings.filter((p) => p.slug !== slug).map((p) => <li key={p.slug}><a href={`#/leetcode/${p.slug}`}><span>{p.title}</span>{solved.has(p.slug) && <span className="good">Solved</span>}<Pill level={p.difficulty} /></a></li>)}</ul></section>}
        </div>
        <NotePanel item={`leetcode/${slug}`} title={title} />
      </div>
    </div>
  );
}
