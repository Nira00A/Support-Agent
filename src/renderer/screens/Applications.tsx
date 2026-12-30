import { useEffect, useState } from 'react';
import { formatDay, localDay } from '../../shared/dates.ts';
import { APPLICATION_STATUSES, type Application, type ApplicationInput, type ApplicationStatus, type ImportResult, type Platform } from '../../shared/types.ts';
import { Confirm, Dialog, PageHead } from '../components/ui.tsx';
import { call, content, plural, swap, toast, useAction, useCall } from '../lib.ts';

const STATUS: Record<ApplicationStatus, string> = {
  saved: 'Saved', applied: 'Applied', assessment: 'Assessment', interview: 'Interview', offer: 'Offer', rejected: 'Rejected', withdrawn: 'Withdrawn',
};
const open = (url: string) => call('app.openLink', url).catch((e: Error) => toast(e.message, 'error'));
const blank = (platformId: number, link = ''): ApplicationInput => ({
  platformId, company: '', role: '', status: 'applied', appliedOn: localDay(), location: '', link, contact: '', nextStep: '', nextStepOn: null, notes: '',
});

export function Applications({ focus }: { focus: number | null }) {
  const { data: list, error } = useCall('applications.list');
  const { data: platforms } = useCall('applications.platforms');
  const [editing, setEditing] = useState<ApplicationInput | null>(null);
  const [importing, setImporting] = useState(false);
  const [sites, setSites] = useState(false);
  const exported = useAction('applications.export', (file) => { if (file) toast(`Saved to ${file}`); });

  // Today links here with the application to open.
  useEffect(() => {
    const found = focus && list?.find((a) => a.id === focus);
    if (found) setEditing(found);
  }, [focus, list === undefined]);

  if (error) throw error;
  if (!list || !platforms) return null;
  const active = list.filter((a) => ['applied', 'assessment', 'interview'].includes(a.status)).length;
  const close = () => { setEditing(null); if (focus) swap('jobs'); };

  return (
    <div className="page wide">
      <PageHead title="Jobs" detail={list.length ? `${active} in progress, ${list.length} in total` : 'Track every company you approach, whichever site you use.'}>
          <button type="button" onClick={() => setSites(true)}>Edit sites</button>
          <button type="button" onClick={() => setImporting(true)}>Import CSV</button>
          <button type="button" disabled={!list.length} onClick={() => exported.mutate(undefined)}>Export CSV</button>
      </PageHead>
      <div className="tools">
        <AddByLink platforms={platforms} onAdd={setEditing} />
        <JobSearch platforms={platforms} />
      </div>
      {list.length > 0 && <Stages list={list} />}
      {platforms.filter((p) => list.some((a) => a.platformId === p.id)).map((p) => <PlatformTable key={p.id} platform={p} list={list.filter((a) => a.platformId === p.id)} onEdit={setEditing} onAdd={() => setEditing(blank(p.id))} />)}
      <section className="other-sites" aria-label="Sites without applications">
        <h2>{list.length ? 'Nothing sent here yet' : 'Start with a site'}</h2>
        <ul className="plain">{platforms.filter((p) => !list.some((a) => a.platformId === p.id)).map((p) => <li key={p.id}><span>{p.name}</span>{p.home && <button type="button" className="quiet" aria-label={`Open ${p.name}`} onClick={() => void open(p.home)}>Open site</button>}<button type="button" className="quiet" aria-label={`Add to ${p.name}`} onClick={() => setEditing(blank(p.id))}>Add</button></li>)}</ul>
      </section>
      {editing && <Editor key={editing.id ?? 'new'} value={editing} platforms={platforms} onClose={close} />}
      {importing && <Import platforms={platforms} onClose={() => setImporting(false)} />}
      {sites && <Sites platforms={platforms} onClose={() => setSites(false)} />}
    </div>
  );
}

/** How many are at each step, as a row that reads like the way to an offer. */
function Stages({ list }: { list: Application[] }) {
  const steps = (['saved', 'applied', 'assessment', 'interview', 'offer'] as const).map((s) => [s, list.filter((a) => a.status === s).length] as const);
  return <ol className="job-stages plain" aria-label="Where they are">{steps.map(([s, n]) => <li key={s} className={n ? undefined : 'none'}><b>{n}</b><span>{STATUS[s]}</span></li>)}</ol>;
}

function AddByLink({ platforms, onAdd }: { platforms: Platform[]; onAdd: (a: ApplicationInput) => void }) {
  const [link, setLink] = useState('');
  const add = async () => {
    const url = link.trim();
    const found = url ? await call('applications.detect', url).catch(() => null) : null;
    onAdd(blank(found ?? (url ? platforms.find((p) => !p.domain) : platforms[0])?.id ?? platforms[0]!.id, url));
    setLink('');
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void add(); }}>
      <label htmlFor="job-link">Add an application</label>
      <div className="join"><input id="job-link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="Paste the job link, or leave empty" /><button type="submit" className="primary">Add</button></div>
    </form>
  );
}

function JobSearch({ platforms }: { platforms: Platform[] }) {
  const { data: settings } = useCall('settings.get');
  const saved = JSON.parse(localStorage.getItem('job-search') ?? 'null') as { role: string; city: string; sites: number[] } | null;
  const [role, setRole] = useState(saved?.role ?? '');
  const [city, setCity] = useState(saved?.city ?? '');
  const [sites, setSites] = useState<number[]>(saved?.sites ?? platforms.filter((p) => p.search).map((p) => p.id));
  const search = useAction('applications.search', (n) => toast(`Opened ${plural(n, 'site')} in your browser`));
  const hint = content().index.roles.find((r) => r.id === settings?.role)?.title ?? 'AI engineer';
  const run = () => {
    localStorage.setItem('job-search', JSON.stringify({ role, city, sites }));
    search.mutate({ role: role.trim() || hint, city, platforms: sites });
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); run(); }}>
      <label htmlFor="job-role">Search several sites at once</label>
      <div className="join"><input id="job-role" value={role} placeholder={hint} onChange={(e) => setRole(e.target.value)} /><input aria-label="City" value={city} placeholder="City" onChange={(e) => setCity(e.target.value)} /><button type="submit" disabled={sites.length === 0}>Open searches</button></div>
      <div className="checks">{platforms.filter((p) => p.home).map((p) => <label key={p.id} className="check" title={p.search ? undefined : 'Opens the site itself, without the search filled in'}><input type="checkbox" checked={sites.includes(p.id)} onChange={(e) => setSites(e.target.checked ? [...sites, p.id] : sites.filter((s) => s !== p.id))} />{p.name}</label>)}</div>
    </form>
  );
}

function PlatformTable({ platform, list, onEdit, onAdd }: { platform: Platform; list: Application[]; onEdit: (a: Application) => void; onAdd: () => void }) {
  const save = useAction('applications.save');
  return (
    <section className="platform" aria-label={platform.name}>
      <header className="section-head">
        <h2>{platform.name}</h2><span className="count">{list.length}</span>
        {platform.home && <button type="button" className="quiet" onClick={() => void open(platform.home)}>Open site</button>}
        <button type="button" className="quiet" onClick={onAdd}>Add</button>
      </header>
      {list.length > 0 && (
        <div className="table-scroll">
          <table className="applications">
            <colgroup><col style={{ width: '20%' }} /><col style={{ width: '22%' }} /><col style={{ width: '130px' }} /><col style={{ width: '110px' }} /><col /><col style={{ width: '70px' }} /></colgroup>
            <thead><tr><th>Company</th><th>Role</th><th>Status</th><th>Applied</th><th>Next step</th><th>Job</th></tr></thead>
            <tbody>
              {list.map((a) => (
                <tr key={a.id}>
                  <td><button type="button" className="link" onClick={() => onEdit(a)}>{a.company}</button></td>
                  <td>{a.role}</td>
                  <td><select className={`status ${a.status}`} aria-label={`Status for ${a.company}`} value={a.status} onChange={(e) => save.mutate({ ...a, status: e.target.value as ApplicationStatus })}>{APPLICATION_STATUSES.map((s) => <option key={s} value={s}>{STATUS[s]}</option>)}</select></td>
                  <td>{a.appliedOn ? formatDay(a.appliedOn, { day: 'numeric', month: 'short', year: '2-digit' }) : ''}</td>
                  <td>{a.nextStep}{a.nextStepOn && <span className={a.nextStepOn < localDay() ? 'late' : 'muted'}> {formatDay(a.nextStepOn, { day: 'numeric', month: 'short' })}</span>}</td>
                  <td>{a.link && <button type="button" className="link" title={a.link} onClick={() => void open(a.link)}>Open</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Editor({ value, platforms, onClose }: { value: ApplicationInput; platforms: Platform[]; onClose: () => void }) {
  const [a, setA] = useState(value);
  const [removing, setRemoving] = useState(false);
  const { data: resumes } = useCall('resumes.list');
  const save = useAction('applications.save', onClose);
  const remove = useAction('applications.remove', onClose);
  const set = (changes: Partial<ApplicationInput>) => setA({ ...a, ...changes });
  if (removing) return <Confirm title={`Delete ${a.company}?`} text="This removes the application and its notes. Points already earned stay." action="Delete" onConfirm={() => remove.mutate(a.id!)} onClose={() => setRemoving(false)} />;
  return (
    <Dialog title={a.id ? a.company || 'Application' : 'New application'} onClose={onClose} wide>
      <form className="form-grid" onSubmit={(e) => { e.preventDefault(); save.mutate(a); }}>
        <label>Company<input required autoFocus value={a.company} onChange={(e) => set({ company: e.target.value })} /></label>
        <label>Role<input value={a.role} onChange={(e) => set({ role: e.target.value })} /></label>
        <label>Site<select value={a.platformId} onChange={(e) => set({ platformId: Number(e.target.value) })}>{platforms.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label>Status<select value={a.status} onChange={(e) => set({ status: e.target.value as ApplicationStatus })}>{APPLICATION_STATUSES.map((s) => <option key={s} value={s}>{STATUS[s]}</option>)}</select></label>
        <label>Applied on<input type="date" value={a.appliedOn ?? ''} onChange={(e) => set({ appliedOn: e.target.value || null })} /></label>
        <label>Location<input value={a.location} onChange={(e) => set({ location: e.target.value })} /></label>
        <label className="full">Resume you sent<select value={a.resumeId ?? ''} onChange={(e) => set({ resumeId: e.target.value ? Number(e.target.value) : null })}><option value="">{resumes?.length ? 'Not chosen' : 'Add one under Resume match first'}</option>{resumes?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
        <label className="full">Job link<input type="url" value={a.link} onChange={(e) => set({ link: e.target.value })} /></label>
        <label>Next step<input value={a.nextStep} placeholder="Second interview, send portfolio" onChange={(e) => set({ nextStep: e.target.value })} /></label>
        <label>Next step on<input type="date" value={a.nextStepOn ?? ''} onChange={(e) => set({ nextStepOn: e.target.value || null })} /></label>
        <label className="full">Contact<input value={a.contact} placeholder="Recruiter name, email or phone" onChange={(e) => set({ contact: e.target.value })} /></label>
        <label className="full">Notes<textarea value={a.notes} placeholder="Interview links, questions they asked, salary range" onChange={(e) => set({ notes: e.target.value })} /></label>
        <div className="actions full foot"><button type="submit" className="primary" disabled={save.isPending}>Save</button><button type="button" onClick={onClose}>Cancel</button>{a.id && <button type="button" className="quiet push" onClick={() => setRemoving(true)}>Delete</button>}</div>
      </form>
    </Dialog>
  );
}

function Import({ platforms, onClose }: { platforms: Platform[]; onClose: () => void }) {
  const [platform, setPlatform] = useState(platforms.find((p) => p.name === 'LinkedIn')?.id ?? platforms[0]!.id);
  const [result, setResult] = useState<ImportResult | null>(null);
  const run = useAction('applications.import', setResult);
  return (
    <Dialog title="Import applications" onClose={onClose}>
      {result ? (
        <>
          <p>{plural(result.added, 'application')} added. {result.skipped > 0 && `${result.skipped} already in your list.`}</p>
          {result.failed.length > 0 && <><p className="late">{plural(result.failed.length, 'row')} could not be read:</p><ul className="plain">{result.failed.slice(0, 20).map((f) => <li key={f.line}>Line {f.line}: {f.reason}</li>)}</ul></>}
          <div className="actions"><button type="button" className="primary" onClick={onClose}>Done</button></div>
        </>
      ) : (
        <>
          <p>LinkedIn: open Settings, Data privacy, then Get a copy of your data, and select your job applications. When the email arrives, unzip the download and choose "Job Applications.csv" here.</p>
          <p>Any other CSV works if it has a "Company" column. Importing the same file twice adds nothing new.</p>
          <label>Site for rows that do not name one<select value={platform} onChange={(e) => setPlatform(Number(e.target.value))}>{platforms.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <div className="actions"><button type="button" className="primary" disabled={run.isPending} onClick={() => run.mutate(platform)}>Choose file</button><button type="button" onClick={onClose}>Cancel</button></div>
        </>
      )}
    </Dialog>
  );
}

function Sites({ platforms, onClose }: { platforms: Platform[]; onClose: () => void }) {
  const empty = { name: '', home: '', search: '' };
  const [site, setSite] = useState<{ id?: number; name: string; home: string; search: string }>(empty);
  const save = useAction('applications.savePlatform', () => setSite(empty));
  const remove = useAction('applications.removePlatform');
  return (
    <Dialog title="Job sites" onClose={onClose} wide>
      <ul className="rows">
        {platforms.map((p) => <li key={p.id}><span>{p.name}</span><span className="muted">{p.home || 'No address'}</span><button type="button" className="quiet" onClick={() => setSite({ id: p.id, name: p.name, home: p.home, search: p.search })}>Edit</button><button type="button" className="quiet" disabled={p.count > 0} title={p.count > 0 ? 'It still has applications' : undefined} onClick={() => remove.mutate(p.id)}>Remove</button></li>)}
      </ul>
      <form className="form-grid" onSubmit={(e) => { e.preventDefault(); save.mutate(site); }}>
        <h3 className="full">{site.id ? `Edit ${platforms.find((p) => p.id === site.id)?.name}` : 'Add a site'}</h3>
        <label>Name<input required value={site.name} onChange={(e) => setSite({ ...site, name: e.target.value })} /></label>
        <label>Address<input value={site.home} placeholder="https://" onChange={(e) => setSite({ ...site, home: e.target.value })} /></label>
        <label className="full">Search address<input value={site.search} placeholder="https://site.com/jobs?q={role}&city={city}" onChange={(e) => setSite({ ...site, search: e.target.value })} /></label>
        <p className="hint full">Search the site once in your browser, copy the address, and replace your words with {'{role}'} and {'{city}'}.</p>
        <div className="actions full"><button type="submit" className="primary">{site.id ? 'Save site' : 'Add site'}</button>{site.id && <button type="button" onClick={() => setSite(empty)}>Cancel</button>}</div>
      </form>
    </Dialog>
  );
}
