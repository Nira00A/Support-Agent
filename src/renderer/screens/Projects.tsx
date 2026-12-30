import { useState } from 'react';
import type { Milestone, Project } from '../../shared/career.ts';
import { formatDay } from '../../shared/dates.ts';
import { Icon } from '../components/marks.tsx';
import { Meter, PageHead } from '../components/ui.tsx';
import { content, duration, openLink, plural, swap, toast, useAction, useCall } from '../lib.ts';

export function Projects({ view }: { view: string }) {
  const { data } = useCall('projects.list');
  const { data: settings } = useCall('settings.get');
  const start = useAction('projects.start', () => toast('Project started'));
  if (!data || !settings) return null;
  const roles = content().index.roles;
  const project = data.find((p) => p.role === (view || settings.role)) ?? data[0]!;
  const reached = Object.keys(project.ticks).length;
  const next = project.milestones.find((m) => !project.ticks[m.id]);
  const hours = project.milestones.filter((m) => !project.ticks[m.id]).reduce((n, m) => n + m.hours, 0);
  return (
    <div className="page">
      <PageHead title="Portfolio projects" detail="One project per role that proves you can do the job. Finish one instead of starting five." />
      <div className="chips role-chips" role="tablist" aria-label="Role">
        {data.map((p) => { const n = Object.keys(p.ticks).length; return <button key={p.role} type="button" role="tab" className="chip" aria-selected={p === project} aria-pressed={p === project} onClick={() => swap(`projects/${p.role}`)}>{roles.find((r) => r.id === p.role)!.title}{n > 0 && <span className="count">{n}/{p.milestones.length}</span>}</button>; })}
      </div>
      <div key={project.role} className="with-side wide-side">
        <div className="stack">
          <section className="card project-head">
            <h2>{project.title}</h2>
            <p>{project.pitch}</p>
            <Meter value={reached / project.milestones.length} color="green" label="Milestones reached" />
            <div className="actions">
              {!project.startedOn && <button type="button" className="primary" onClick={() => start.mutate(project.role)}>Start this project</button>}
              <span className="muted">{reached} of {plural(project.milestones.length, 'milestone')}{hours > 0 ? `, about ${duration(hours * 60)} to go` : ', finished'}</span>
            </div>
          </section>
          <ol className="milestones plain">{project.milestones.map((m, i) => <MilestoneRow key={m.id} project={project} milestone={m} number={i + 1} open={m === next} />)}</ol>
        </div>
        <aside className="stack">
          <section className="card"><h2>What it proves</h2><ul className="bullets">{project.proves.map((p) => <li key={p}>{p}</li>)}</ul></section>
          <section className="card"><h2>For your resume</h2><p>{project.resume}</p><p className="hint">Replace the brackets with your real numbers.</p><button type="button" onClick={() => void navigator.clipboard.writeText(project.resume).then(() => toast('Copied'))}><Icon name="copy" />Copy</button></section>
          <LinkForm key={project.role + project.link} project={project} />
          <section className="card"><h2>In more depth</h2><ul className="plain">{project.lessons.map((id) => <li key={id}><a href={`#/lesson/${id}`}>{content().lessons.get(id)?.title}</a></li>)}</ul></section>
        </aside>
      </div>
    </div>
  );
}

function LinkForm({ project }: { project: Project }) {
  const [link, setLink] = useState(project.link);
  const save = useAction('projects.link', () => toast('Link saved'));
  return (
    <form className="card" onSubmit={(e) => { e.preventDefault(); save.mutate({ role: project.role, link: link.trim() }); }}>
      <h2>Your repository</h2>
      <input type="url" aria-label="Address of your repository" value={link} placeholder="https://github.com/you/project" onChange={(e) => setLink(e.target.value)} />
      <div className="actions"><button type="submit" disabled={link.trim() === project.link}>Save</button>{project.link && <button type="button" className="quiet" onClick={() => openLink(project.link)}>Open it</button>}</div>
    </form>
  );
}

function MilestoneRow({ project, milestone: m, number, open: next }: { project: Project; milestone: Milestone; number: number; open: boolean }) {
  const tick = project.ticks[m.id];
  const [proof, setProof] = useState('');
  const mark = useAction('projects.tick');
  return (
    <li className={tick ? 'done' : next ? 'next' : undefined}>
      <span className="step" aria-hidden="true">{tick ? <Icon name="check" size={18} /> : number}</span>
      <details open={next}>
        <summary><h3>{m.title}</h3><span className="muted">{tick ? `Reached ${formatDay(tick.on, { day: 'numeric', month: 'short' })}` : `About ${m.hours} h`}</span></summary>
        <p>{m.what}</p>
        <p className="done-when"><b>Done when:</b> {m.done}</p>
        <div className="chips">{m.lessons.map((id) => <a key={id} className="chip" href={`#/lesson/${id}`}>{content().lessons.get(id)?.title}</a>)}</div>
        {tick ? <p className="proof">{/^https?:/.test(tick.proof) ? <button type="button" className="link" onClick={() => openLink(tick.proof)}>{tick.proof}</button> : tick.proof} <button type="button" className="quiet" onClick={() => mark.mutate({ role: project.role, milestone: m.id, proof: null })}>Undo</button></p>
          : <form className="join" onSubmit={(e) => { e.preventDefault(); mark.mutate({ role: project.role, milestone: m.id, proof }); }}><input aria-label={`Proof for ${m.title}`} value={proof} placeholder="A link, a number, or what someone said" onChange={(e) => setProof(e.target.value)} /><button type="submit" disabled={proof.trim().length < 3}>Mark as reached</button></form>}
      </details>
    </li>
  );
}
