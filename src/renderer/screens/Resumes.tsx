import { useState } from 'react';
import type { FoundJob, Requirement, Resume, ResumeMatch } from '../../shared/career.ts';
import { formatDay } from '../../shared/dates.ts';
import { AgentPicker, Busy, useAgent, type AgentHere } from '../components/AgentTask.tsx';
import { Icon, type IconName } from '../components/marks.tsx';
import { Score, toneOf } from '../components/Result.tsx';
import { ResumeSheet } from '../components/ResumeSheet.tsx';
import { Confirm, Dialog, Empty, PageHead, Tabs } from '../components/ui.tsx';
import { agentsNow, arrive, call, content, go, openLink, plural, practiseTopic, queryClient, toast, useAction, useCall, useKept, useRunning } from '../lib.ts';

type Part = 'jobs' | 'says' | 'match';

/** The resume on the left as it was made, and beside it what the agent makes of it. */
export function Resumes({ view }: { view: string }) {
  const { data: resumes } = useCall('resumes.list');
  const { data: matches } = useCall('resumes.matches');
  const [chosen, setChosen] = useKept('resume', 0);
  const [part, setPart] = useKept<Part>('resume-part', 'says');
  const [editing, setEditing] = useState(false);
  const agent = useAgent();
  const { data: settings } = useCall('settings.get');
  const study = useAction('resumes.study');
  const jobs = useAction('resumes.jobs');
  /** Reads a new resume and then looks for jobs. The owner asked for both by adding it, and can stop either. */
  const work = async (id: number) => {
    try {
      const { current, all } = await agentsNow();
      if (!current) return;
      await study.mutateAsync(id);
      if (all[current].searches) { setPart('jobs'); await jobs.mutateAsync({ id, where: settings?.jobsWhere ?? '' }); }
    } catch { /* The message is already on screen. */ }
  };
  const add = useAction('resumes.add', (id) => {
    if (id === null) return;
    void queryClient.invalidateQueries({ queryKey: ['resumes.file', id] });
    setChosen(id); setPart('says');
    void work(id);
  });
  if (!resumes || !matches || !settings) return null;
  const match = view ? matches.find((m) => m.id === Number(view)) : undefined;
  if (match) return <Match match={match} />;
  const resume = resumes.find((r) => r.id === chosen) ?? resumes[0];
  if (!resume) {
    return (
      <div className="page">
        <PageHead title="Resume match" />
        <section className="card start">
          <h2>Add your resume</h2>
          <p>You see it here just as you made it. Your agent then tells you what it says about you, and looks on the web for open jobs that fit it.</p>
          <div className="actions"><button type="button" className="primary" disabled={add.isPending} onClick={() => add.mutate(undefined)}>{add.isPending ? 'Reading' : 'Choose a file'}</button><AgentPicker agent={agent} plain /></div>
          <p className="hint">PDF, Word, Markdown or text. The file stays in your data folder. Email addresses, phone numbers and links are taken out before the agent reads its words.</p>
        </section>
      </div>
    );
  }
  return (
    <div className="page">
      <PageHead title="Resume match">
        {resumes.length > 1 && <select aria-label="Resume" value={resume.id} onChange={(e) => setChosen(Number(e.target.value))}>{resumes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>}
        <button type="button" disabled={add.isPending} onClick={() => add.mutate(undefined)}><Icon name="plus" />{add.isPending ? 'Reading' : 'Add a resume'}</button>
      </PageHead>
      <div className="resume-parts">
        <section aria-label="Your resume">
          <header className="sheet-head"><b>{resume.name}</b><button type="button" className="quiet" onClick={() => setEditing(true)}>Change</button></header>
          {resume.file === '' && <p className="notice">Only the words of this one were kept. <button type="button" className="link" onClick={() => add.mutate(resume.id)}>Add its file</button> to see it as you made it.</p>}
          <ResumeSheet key={resume.id} resume={resume} />
        </section>
        <div className="resume-side">
          <Tabs label="About this resume" value={part} onChange={setPart} tabs={[{ id: 'says', label: 'What it says' }, { id: 'jobs', label: `Jobs for it${resume.jobs?.list.length ? ` (${resume.jobs.list.length})` : ''}` }, { id: 'match', label: 'Check a job' }]} />
          {part === 'says' ? <Says key={resume.id} resume={resume} agent={agent} onRead={() => study.mutate(resume.id)} onJobs={() => setPart('jobs')} />
            : part === 'jobs' ? <Jobs key={resume.id} resume={resume} agent={agent} start={settings.jobsWhere} onFind={(where) => jobs.mutate({ id: resume.id, where })} />
              : <Compare resume={resume} agent={agent} matches={matches} />}
        </div>
      </div>
      {editing && <Editor value={resume} onReplace={() => add.mutate(resume.id)} onClose={() => setEditing(false)} />}
    </div>
  );
}

function Says({ resume, agent, onRead, onJobs }: { resume: Resume; agent: AgentHere; onRead: () => void; onJobs: () => void }) {
  const busy = useRunning('resumes.study').some((r) => r.input === resume.id);
  const { study } = resume;
  if (busy) return <Busy job="resume">{agent.name} is reading your resume. This can take a minute.</Busy>;
  if (!study) return <div className="stack"><p>See what a recruiter takes from it, which job titles to search for, and what to change first.</p><div className="actions"><button type="button" className="primary" disabled={!agent.ready} onClick={onRead}>Read my resume</button><AgentPicker agent={agent} /></div></div>;
  return (
    <div className="stack says">
      <p>{study.summary}</p>
      <section><h2>Search for these titles</h2><div className="chips">{study.roles.map((r) => <span key={r} className="chip">{r}</span>)}</div><button type="button" onClick={onJobs}>See jobs for it</button></section>
      {study.fixes.length > 0 && <section><h2>Change first</h2><ol>{study.fixes.map((f) => <li key={f.what}><b>{f.what}</b><p>{f.how}</p></li>)}</ol></section>}
      {study.strengths.length > 0 && <section><h2>What stands out</h2><ul>{study.strengths.map((s) => <li key={s}>{s}</li>)}</ul></section>}
      <footer><span className="muted">By {study.by}, {formatDay(study.day, { day: 'numeric', month: 'short' })}</span><button type="button" className="quiet" disabled={!agent.ready} onClick={onRead}>Read it again</button></footer>
    </div>
  );
}

const FIT = { strong: ['Strong fit', 'solid'], good: ['Good fit', 'good-fit'], stretch: ['Stretch', 'shaky'] } as const;

function Jobs({ resume, agent, start, onFind }: { resume: Resume; agent: AgentHere; start: string; onFind: (where: string) => void }) {
  const [where, setWhere] = useKept('jobs-where', start);
  const busy = useRunning('resumes.jobs').some((r) => r.input.id === resume.id);
  const { jobs } = resume;
  if (busy) return <Busy job="jobs">{agent.name} is searching the web for jobs that fit. This can take several minutes, and you can leave this page meanwhile.</Busy>;
  const can = agent.ready && agent.view?.searches;
  return (
    <div className="stack">
      <form className="fields" onSubmit={(e) => { e.preventDefault(); onFind(where); }}>
        <label>Where<input value={where} maxLength={120} placeholder="Berlin, or remote in Europe" onChange={(e) => setWhere(e.target.value)} /></label>
        <div className="actions"><button type="submit" className={jobs ? undefined : 'primary'} disabled={!can}>{jobs ? 'Search again' : 'Find jobs on the web'}</button><AgentPicker agent={agent} /></div>
        {agent.ready && !can && <p className="hint">{agent.name} cannot search the web from Cobalt. Claude and GPT can. The searches below work with every agent.</p>}
      </form>
      {jobs && jobs.list.length === 0 && <Empty>{jobs.by} found nothing that is open{jobs.where && ` in ${jobs.where}`}. Try another place, or the searches below.</Empty>}
      {jobs && jobs.list.length > 0 && <><ul className="found plain">{jobs.list.map((j) => <Found key={j.link} job={j} resume={resume.id} />)}</ul><p className="hint">Found by {jobs.by} on {formatDay(jobs.day, { day: 'numeric', month: 'long' })}. Jobs close quickly, so check that each one is still open.</p></>}
      <Searches roles={resume.study?.roles ?? []} where={where} />
    </div>
  );
}

function Found({ job: j, resume }: { job: FoundJob; resume: number }) {
  const { data: platforms } = useCall('applications.platforms');
  const { data: applications } = useCall('applications.list');
  const save = useAction('applications.save', () => toast(`${j.company} is saved in Applications`));
  const [label, tone] = FIT[j.fit];
  const saved = applications?.some((a) => a.link === j.link);
  const keepIt = async () => {
    const site = await call('applications.detect', j.link).catch(() => null) ?? platforms?.find((p) => p.name === 'Company site')?.id ?? platforms?.[0]?.id;
    if (site) save.mutate({ platformId: site, company: j.company.slice(0, 300), role: j.title.slice(0, 300), status: 'saved', appliedOn: null, location: j.place, link: j.link, contact: '', nextStep: '', nextStepOn: null, notes: j.missing && `To close: ${j.missing}`, resumeId: resume });
  };
  return (
    <li>
      <header><h3><button type="button" className="link" onClick={() => openLink(j.link)}>{j.title}</button></h3><span className={`rated ${tone}`}>{label}</span></header>
      <p className="muted">{j.company}{j.place && `, ${j.place}`}</p>
      <p>{j.why}</p>
      {j.missing && <p className="muted">Missing: {j.missing}</p>}
      <div className="actions"><button type="button" onClick={() => openLink(j.link)}><Icon name="out" />Open the job</button>{saved ? <span className="good"><Icon name="check" />In Applications</span> : <button type="button" className="quiet" disabled={save.isPending} onClick={() => void keepIt()}>Save to Applications</button>}</div>
    </li>
  );
}

/** Opens a job site's own search in the browser, already filled in. Works without any agent. */
function Searches({ roles, where }: { roles: string[]; where: string }) {
  const { data: platforms } = useCall('applications.platforms');
  const { data: settings } = useCall('settings.get');
  const search = useAction('applications.search');
  const own = content().index.roles.find((r) => r.id === settings?.role)?.title;
  const list = roles.length ? roles : own ? [own] : [];
  const [role, setRole] = useState('');
  const title = list.includes(role) ? role : list[0] ?? '';
  const sites = platforms?.filter((p) => p.search).slice(0, 6) ?? [];
  if (!title || sites.length === 0) return null;
  return (
    <section className="searches">
      <h2>Search the sites yourself</h2>
      <div className="chips">{list.length > 1 && <select aria-label="Job title" value={title} onChange={(e) => setRole(e.target.value)}>{list.map((r) => <option key={r}>{r}</option>)}</select>}{sites.map((p) => <button key={p.id} type="button" className="chip" onClick={() => search.mutate({ role: title, city: where, platforms: [p.id] })}>{p.name}</button>)}</div>
    </section>
  );
}

function Compare({ resume, agent, matches }: { resume: Resume; agent: AgentHere; matches: ResumeMatch[] }) {
  const [posting, setPosting] = useKept('match-posting', '');
  const match = useAction('resumes.match', (id) => { setPosting(''); arrive('resumes', `resumes/${id}`, 'Your resume match is ready'); });
  const matching = useRunning('resumes.match').length > 0;
  if (matching) return <Busy job="match">{agent.name} is holding {resume.name} against the job. This can take a minute.</Busy>;
  return (
    <div className="stack">
      <form className="fields" onSubmit={(e) => { e.preventDefault(); match.mutate({ resume: resume.id, posting }); }}>
        <label>Job description<textarea className="tall" value={posting} placeholder="Paste the whole text of the job posting" onChange={(e) => setPosting(e.target.value)} /></label>
        <div className="actions"><button type="submit" className="primary" disabled={!agent.ready || posting.trim().length < 80}>Check the match</button><AgentPicker agent={agent} /></div>
      </form>
      {matches.length > 0 && <section><h2>Earlier checks</h2><ul className="rounds plain">{matches.map((m) => <li key={m.id}><a href={`#/resumes/${m.id}`}><span className={`grade ${toneOf(m.score)}`}>{m.score}</span><span>{m.title}<small>{m.resume}, {formatDay(m.day, { day: 'numeric', month: 'short' })}</small></span></a></li>)}</ul></section>}
    </div>
  );
}

const MET: Record<Requirement['met'], [label: string, icon: IconName, tone: string]> = { yes: ['Shown', 'check', 'solid'], partly: ['Partly', 'right', 'shaky'], no: ['Missing', 'close', 'missed'] };

function Match({ match: m }: { match: ResumeMatch }) {
  const [removing, setRemoving] = useState(false);
  const remove = useAction('resumes.removeMatch', () => go('resumes'));
  const missing = m.requirements.filter((r) => r.met !== 'yes' && r.topic);
  const order = { no: 0, partly: 1, yes: 2 };
  const sorted = [...m.requirements].sort((a, b) => Number(b.must) - Number(a.must) || order[a.met] - order[b.met]);
  return (
    <div className="page">
      <PageHead title={m.title} back="resumes" detail={`${m.resume}, ${formatDay(m.day)}`}><button type="button" className="quiet" onClick={() => setRemoving(true)}>Delete</button></PageHead>
      <div className="with-side wide-side">
        <div className="stack">
          <section className="card verdict"><Score value={m.score} label="Match" /><div><h2>{m.score >= 75 ? 'Worth sending now' : m.score >= 50 ? 'Worth sending after the rewrites' : 'A stretch with this resume'}</h2><p>{m.summary}</p></div></section>
          <section className="card">
            <h2>What the job asks for</h2>
            <ul className="needs plain">{sorted.map((r) => { const [label, icon, tone] = MET[r.met]; return <li key={r.need}><span><b>{r.need}</b> {!r.must && <small className="muted">nice to have</small>}{r.proof && <p>{r.proof}</p>}</span><span className={`rated ${tone}`}><Icon name={icon} />{label}</span></li>; })}</ul>
          </section>
          {m.rewrites.length > 0 && <section className="card"><h2>Lines to rewrite</h2><p className="muted">Keep only what is true. Numbers in brackets are for you to fill in.</p><ol className="rewrites plain">{m.rewrites.map((r) => <li key={r.after}><p className="before">{r.before}</p><p className="after-line">{r.after}</p><p className="muted">{r.why}</p><button type="button" className="quiet" onClick={() => void navigator.clipboard.writeText(r.after).then(() => toast('Copied'))}><Icon name="copy" />Copy</button></li>)}</ol></section>}
        </div>
        <aside className="card">
          <h2>Close the gaps</h2>
          {missing.length === 0 ? <p className="muted">Nothing here maps to a topic you can study.</p> : <ul className="plain moves">{[...new Set(missing.map((r) => r.topic))].map((id) => <li key={id}><a href="#/practice" onClick={() => practiseTopic(id)}><span>{content().index.topics.find((t) => t.id === id)?.title}</span><small>{missing.filter((r) => r.topic === id).map((r) => r.need).join(', ')}</small></a></li>)}</ul>}
          <p className="hint">The score counts what the job insists on twice as much as what it would like.</p>
        </aside>
      </div>
      {removing && <Confirm title="Delete this match?" text="The resume stays." action="Delete" onConfirm={() => remove.mutate(m.id)} onClose={() => setRemoving(false)} />}
    </div>
  );
}

function Editor({ value, onReplace, onClose }: { value: Resume; onReplace: () => void; onClose: () => void }) {
  const [name, setName] = useState(value.name);
  const [removing, setRemoving] = useState(false);
  const rename = useAction('resumes.rename', onClose);
  const remove = useAction('resumes.remove', onClose);
  const open = useAction('resumes.open');
  if (removing) return <Confirm title={`Delete ${value.name}?`} text="Its file in Cobalt, its jobs and its checks are deleted too. Applications that used it stay, and so does the file you added it from." action="Delete" onConfirm={() => remove.mutate(value.id)} onClose={() => setRemoving(false)} />;
  return (
    <Dialog title="Resume" onClose={onClose}>
      <form className="fields" onSubmit={(e) => { e.preventDefault(); rename.mutate({ id: value.id, name }); }}>
        <label>Name<input autoFocus required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <p className="hint">{value.applications ? `Sent with ${plural(value.applications, 'application')}. ` : ''}Added {formatDay(value.addedOn, { day: 'numeric', month: 'long' })}.</p>
        <div className="actions">{value.file !== '' && <button type="button" onClick={() => open.mutate(value.id)}>Open in its own app</button>}<button type="button" onClick={() => { onClose(); onReplace(); }}>Replace with a newer file</button></div>
        <div className="actions"><button type="submit" className="primary" disabled={rename.isPending || !name.trim()}>Save</button><button type="button" className="quiet push" onClick={() => setRemoving(true)}>Delete</button></div>
      </form>
    </Dialog>
  );
}
