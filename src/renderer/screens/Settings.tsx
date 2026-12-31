import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Input, MoveProgress } from '../../shared/api.ts';
import { AGENT_IDS, AGENTS, type AgentId, type MoveCheck, type Settings, type SourceState, type SyncState } from '../../shared/types.ts';
import { Icon } from '../components/marks.tsx';
import { Connect, ModelSelect, whoReads } from '../components/Agents.tsx';
import { useAgent } from '../components/AgentTask.tsx';
import { Choice, Confirm, Dialog, PageHead, Switch, Tabs } from '../components/ui.tsx';
import { ago, call, openLink, plural, refresh, swap, toast, useAction, useCall, useKept } from '../lib.ts';
import { Placement, PlanFields } from './Setup.tsx';

const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

export function SettingsScreen({ view }: { view: string }) {
  const { data: settings, error } = useCall('settings.get');
  const [quiz, setQuiz] = useState(false);
  if (error) throw error;
  if (!settings) return null;
  const tab = view === 'apps' ? 'apps' : 'general';

  const changePlan = async (changes: Input<'settings.update'>) => {
    try {
      await call('settings.update', changes);
      await call('today.replan');
      await refresh();
    } catch (e) { toast((e as Error).message, 'error'); }
  };
  if (quiz) return <div className="page narrow"><Placement onBack={() => setQuiz(false)} onDone={(foundations) => { setQuiz(false); void changePlan({ foundations }); toast('Path updated'); }} /></div>;

  return (
    <div className="page narrow settings">
      <PageHead title="Settings" />
      <Tabs label="Settings" value={tab} tabs={[{ id: 'general', label: 'General' }, { id: 'apps', label: 'Connected apps' }]} onChange={(t) => swap(t === 'apps' ? 'settings/apps' : 'settings')} />
      {tab === 'apps' ? <Connections settings={settings} /> : <General settings={settings} changePlan={(c) => void changePlan(c)} onQuiz={() => setQuiz(true)} />}
    </div>
  );
}

function General({ settings, changePlan, onQuiz }: { settings: Settings; changePlan: (changes: Input<'settings.update'>) => void; onQuiz: () => void }) {
  const { data: info } = useCall('app.info');
  const update = useAction('settings.update');
  return (
    <>
      <section>
        <h2>Plan</h2>
        <PlanFields value={settings} onChange={changePlan} />
        <Switch label="LeetCode in the daily plan" hint="Adds NeetCode 150 problems, and ones due to be solved again." on={settings.leetcodeInPlan} onChange={(leetcodeInPlan) => changePlan({ leetcodeInPlan })} />
        <p className="hint">Changing these rebuilds today's plan. A new role adds its path to <a href="#/roadmap">My paths</a>, and progress on every path is kept.</p>
        <div className="actions"><span>{settings.foundations.length ? `${plural(settings.foundations.length, 'foundation lesson')} on your path` : 'No foundation lessons on your path'}</span><button type="button" onClick={onQuiz}>Take the placement quiz</button></div>
      </section>
      <section>
        <h2>Appearance</h2>
        <Choice label="Theme" value={settings.theme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} onChange={(theme) => update.mutate({ theme })} />
        <p className="hint">Animations follow the Windows setting "Animation effects".</p>
      </section>
      <DataFolder />
      <Updates settings={settings} />
      <section>
        <h2>About</h2>
        <p>Cobalt {info?.version}. Everything you do is kept on this PC. News, hackathons, LeetCode, YouTube and most agents use the internet, and <a href="#/settings/apps">Connected apps</a> shows and switches off each one. Updates come from GitHub.</p>
        <p>Lessons, quizzes and most questions come from <button type="button" className="link" onClick={() => openLink(info!.source)}>AI Engineering from Scratch</button> by Rohit Ghumare, under the MIT licence. Curriculum version <code>{info?.commit.slice(0, 7)}</code>. LeetCode lists come from <button type="button" className="link" onClick={() => openLink('https://github.com/neetcode-gh/leetcode')}>NeetCode</button>, also MIT.</p>
      </section>
    </>
  );
}

function Updates({ settings }: { settings: Settings }) {
  const { data: state } = useCall('updates.state');
  const update = useAction('settings.update');
  const check = useAction('updates.check');
  const download = useAction('updates.download');
  const install = useAction('updates.install');
  if (!state) return null;
  const { status, version } = state;
  const said = {
    unsupported: 'Updates work in the installed app only.', idle: 'Not checked yet.', checking: 'Looking for a newer version.', current: 'This is the newest version.',
    available: `Version ${version} is out.`, downloading: `Downloading version ${version}, ${state.percent}%.`, ready: `Version ${version} is downloaded and ready.`, error: 'The check did not work.',
  }[status];
  return (
    <section>
      <h2>Updates</h2>
      <p role="status">You have version {state.current}. {said}</p>
      {state.message && <p className="notice">{state.message}</p>}
      {status === 'downloading' && <progress aria-label="Download" max={100} value={state.percent} />}
      {status === 'ready' && <p className="hint">Cobalt saves a backup, closes, installs and opens again by itself.</p>}
      <div className="actions">
        {status === 'ready' ? <button type="button" className="primary" disabled={install.isPending} onClick={() => install.mutate(undefined)}>Restart and update</button>
          : status === 'available' || status === 'downloading' ? <button type="button" className="primary" disabled={status === 'downloading'} onClick={() => download.mutate(undefined)}>Download update</button>
            : <button type="button" disabled={status === 'checking' || status === 'unsupported'} onClick={() => check.mutate(undefined)}>Check for updates</button>}
        {state.checkedAt && <span className="muted">Checked {ago(state.checkedAt)}</span>}
      </div>
      <Switch label="Look for updates by itself" hint="When you open Cobalt, and every few hours after that. It never downloads without asking." on={settings.updatesOn} onChange={(updatesOn) => update.mutate({ updatesOn })} />
    </section>
  );
}

// ---------- Connected apps ----------

/** One connected app as a line that opens. Closed, it still says how it is doing. */
function App({ name, state, on, children, inner = false }: { name: string; state: string; on: boolean; children: ReactNode; inner?: boolean }) {
  const [open, setOpen] = useKept(`app:${name}`, false);
  const Name = inner ? 'h3' : 'h2';
  return (
    <details className={inner ? 'connection inner' : 'connection'} open={open} onToggle={(e) => { if (e.target === e.currentTarget) setOpen(e.currentTarget.open); }}>
      <summary><Icon name="right" size={14} /><Name>{name}</Name><span className={on ? 'good' : 'muted'}><i className="bead" />{state}</span></summary>
      <div className="inside">{children}</div>
    </details>
  );
}

function Connections({ settings }: { settings: Settings }) {
  return (
    <div className="connections">
      <Agents settings={settings} />
      <Leet settings={settings} />
      <LinkedIn key={settings.shareLink + settings.shareName} settings={settings} />
      <NewsSources settings={settings} />
      <HackathonSites settings={settings} />
      <YouTube />
      <EditorChoice settings={settings} />
      <JobSites />
    </div>
  );
}

/** LinkedIn lets no small app post for a person, so what is connected is who signs, and where to post. */
function LinkedIn({ settings }: { settings: Settings }) {
  const [name, setName] = useState(settings.shareName);
  const [headline, setHeadline] = useState(settings.shareHeadline);
  const [link, setLink] = useState(settings.shareLink);
  const update = useAction('settings.update', () => toast('LinkedIn details saved'));
  const same = name.trim() === settings.shareName && headline.trim() === settings.shareHeadline && link.trim() === settings.shareLink;
  return (
    <App name="LinkedIn" state={settings.shareName ? 'Signed as you' : 'Not set up'} on={Boolean(settings.shareName)}>
      <p>Cobalt writes the post and draws its picture, then opens LinkedIn for you to post it. It never signs in, so it cannot post, read or change anything there.</p>
      <form className="form-grid" onSubmit={(e) => { e.preventDefault(); update.mutate({ shareName: name.trim(), shareHeadline: headline.trim(), shareLink: link.trim() }); }}>
        <label>Name on pictures<input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></label>
        <label>Headline<input value={headline} maxLength={160} placeholder="Learning applied AI in public" onChange={(e) => setHeadline(e.target.value)} /></label>
        <label className="full">Your profile<input type="url" value={link} placeholder="https://www.linkedin.com/in/you" onChange={(e) => setLink(e.target.value)} /></label>
        <div className="actions full"><button type="submit" disabled={same || update.isPending}>Save</button>{settings.shareLink && <button type="button" onClick={() => openLink(settings.shareLink)}>Open my profile</button>}<a href="#/posts">Write a post</a></div>
      </form>
    </App>
  );
}

/** The four agents together: who answers, what they may read, and one line for each. */
function Agents({ settings }: { settings: Settings }) {
  const update = useAction('settings.update');
  const agent = useAgent();
  const [open, setOpen] = useKept('app:agents', true);
  const { retry } = agent;
  const again = useRef(retry);
  again.current = retry;
  // Signing in happens in another window, so this looks again when the owner comes back from it.
  useEffect(() => { const look = () => again.current(); look(); addEventListener('focus', look); return () => removeEventListener('focus', look); }, []);
  const names = agent.connected.map((id) => AGENTS[id].choice);
  return (
    <details className="connection" open={open} onToggle={(e) => { if (e.target === e.currentTarget) setOpen(e.currentTarget.open); }}>
      <summary><Icon name="right" size={14} /><h2>Agents</h2><span className={names.length ? 'good' : 'muted'}><i className="bead" />{!agent.checked ? 'Checking' : names.length ? `${names.join(', ')} connected` : 'None connected'}</span></summary>
      <div className="inside">
        <p>Whoever is connected here can answer in the chat, write problems and prepare interviews. Each one uses your own plan or your own PC, so there are no API credits to buy.</p>
        <div className="agent-list">{AGENT_IDS.map((id) => <AgentCard key={id} id={id} settings={settings} used={agent.ready && agent.id === id} />)}</div>
        <Switch label="Agents may read my notes" hint="Used when you chat." on={settings.claudeNotes} onChange={(claudeNotes) => update.mutate({ claudeNotes })} />
        <Switch label="Agents may read my job applications" hint="Without contact details." on={settings.claudeJobs} onChange={(claudeJobs) => update.mutate({ claudeJobs })} />
        <p className="hint">An agent always sees your progress, plan and the page you have open. Cobalt gives none of them permission to change files or run commands.</p>
      </div>
    </details>
  );
}

const PROGRAMS = { claude: 'claude.exe', gpt: 'codex.exe', gemini: 'agy.exe' } as const;

function AgentCard({ id, settings, used }: { id: AgentId; settings: Settings; used: boolean }) {
  const { data: agents, refetch, isFetching } = useCall('agent.status');
  const data = agents?.all[id];
  const update = useAction('settings.update', () => void refetch());
  const pick = useAction('agent.pick', () => void refetch());
  const status = data?.status;
  const { choice } = AGENTS[id];
  const path = id === 'local' ? '' : settings[`${id}Path`];
  const how = { claude: `Uses your Claude ${status?.state === 'ready' ? status.plan : ''} plan through Claude Code.`, gpt: 'Uses your ChatGPT plan through Codex.', gemini: 'Uses your Google account through Antigravity CLI, which replaced Gemini CLI for personal accounts.', local: 'Runs DeepSeek or any other model you have in Ollama.' }[id];
  return (
    <App inner name={choice} on={status?.state === 'ready'} state={!status ? 'Checking' : status.state === 'ready' ? (used ? 'In use' : 'Connected') : status.state === 'signed-out' ? 'Signed out' : status.state === 'no-model' ? 'No model yet' : 'Not connected'}>
      <p>{how} {whoReads(id, settings, status)}{status?.state === 'ready' && ` ${plural(data!.callsToday, 'call')} from Cobalt today${data!.usage ? `, and ${Math.round(data!.usage.percent)}% of your current limit is used` : ''}.`}</p>
      {status && status.state !== 'ready' && <Connect agent={id} status={status} onRetry={() => void refetch()} />}
      <div className="actions">
        {!used && status?.state === 'ready' && <button type="button" className="primary" onClick={() => update.mutate({ agent: id })}>Use {choice}</button>}
        <ModelSelect agent={id} settings={settings} status={status} />
        <button type="button" disabled={isFetching} onClick={() => void refetch()}>{isFetching ? 'Checking' : 'Check again'}</button>
        {id !== 'local' && <button type="button" onClick={() => pick.mutate(id)}>Choose {PROGRAMS[id]}</button>}
        {path && id !== 'local' && <button type="button" onClick={() => update.mutate({ [`${id}Path`]: '' })}>Find it automatically</button>}
      </div>
    </App>
  );
}

function Synced({ sync }: { sync: SyncState }) {
  if (sync.error) return <p className="notice">The last update failed: {sync.error}{sync.succeededAt && ` It last worked ${ago(sync.succeededAt)}.`}</p>;
  return sync.succeededAt ? <p className="muted">Updated {ago(sync.succeededAt)}.</p> : null;
}

function Leet({ settings }: { settings: Settings }) {
  const { data: state } = useCall('leetcode.state');
  const [user, setUser] = useState(settings.leetcodeUser);
  const [cookie, setCookie] = useState('');
  const connect = useAction('leetcode.connect', (s) => { setCookie(''); toast(s.sync.error || 'LeetCode is connected', s.sync.error ? 'error' : 'info'); });
  const disconnect = useAction('leetcode.disconnect', () => { setUser(''); toast('LeetCode is disconnected'); });
  const sync = useAction('leetcode.sync');
  if (!state) return null;
  return (
    <App name="LeetCode" on={Boolean(state.user)} state={state.user ? `Connected as ${state.user}` : 'Not connected'}>
      <p>Ticks off problems by itself once LeetCode accepts your answer. It checks when you open Cobalt, and at most every 30 minutes. You can also check by hand.</p>
      {state.user ? <><Synced sync={state.sync} /><p className="hint">{state.hasCookie ? 'Reads your full history with your saved cookie.' : 'Reads the recent answers on your public profile. Add a cookie to read your full history.'}</p></> : null}
      <form className="fields" onSubmit={(e) => { e.preventDefault(); connect.mutate({ user: user.trim(), cookie: cookie.trim() }); }}>
        <label>LeetCode username<input required value={user} autoComplete="off" onChange={(e) => setUser(e.target.value)} /></label>
        <details><summary>Read my full history (optional)</summary><label>LEETCODE_SESSION cookie<input type="password" value={cookie} autoComplete="off" placeholder={state.hasCookie ? 'Saved. Paste a new one to replace it.' : ''} onChange={(e) => setCookie(e.target.value)} /></label><p className="hint">On leetcode.com, press F12, open Application, then Cookies, and copy the value of LEETCODE_SESSION. It works like a password, so Cobalt keeps it encrypted by Windows on this PC and sends it only to leetcode.com.</p></details>
        <div className="actions"><button type="submit" className={state.user ? undefined : 'primary'} disabled={connect.isPending || !user.trim()}>{connect.isPending ? 'Connecting' : state.user ? 'Save' : 'Connect LeetCode'}</button>{state.user && <><button type="button" disabled={sync.isPending} onClick={() => sync.mutate(undefined)}>{sync.isPending ? 'Syncing' : 'Sync now'}</button><button type="button" onClick={() => disconnect.mutate(undefined)}>Disconnect</button></>}</div>
      </form>
    </App>
  );
}

function Sources({ list }: { list: SourceState[] }) {
  return <ul className="sources">{list.map((s) => <li key={s.id}><i className={`bead ${s.error ? 'bad' : s.succeededAt ? 'ok' : ''}`} /><span>{s.name}</span><span className="muted">{s.error || (s.succeededAt ? `Worked ${ago(s.succeededAt)}` : 'Not tried yet')}</span></li>)}</ul>;
}

function NewsSources({ settings }: { settings: Settings }) {
  const { data: state } = useCall('news.state');
  const update = useAction('settings.update');
  return (
    <App name="News" on={settings.newsOn} state={settings.newsOn ? 'On' : 'Off'}>
      <Switch label="Fetch news when I open Cobalt" hint="Once every 24 hours, straight from each site." on={settings.newsOn} onChange={(newsOn) => update.mutate({ newsOn })} />
      <Switch label="Summaries by your agent" hint="Usually one call from your plan a day." on={settings.newsSummaries} onChange={(newsSummaries) => update.mutate({ newsSummaries })} />
      {state && <details><summary>{plural(state.sources.length, 'source')}{state.sources.some((s) => s.error) ? `, ${state.sources.filter((s) => s.error).length} not answering` : ''}</summary><Sources list={state.sources} /></details>}
    </App>
  );
}

function HackathonSites({ settings }: { settings: Settings }) {
  const { data: state } = useCall('hackathons.state');
  const { data: kaggle } = useCall('kaggle.state');
  const [token, setToken] = useState('');
  const update = useAction('settings.update');
  const connect = useAction('kaggle.connect', () => { setToken(''); toast('Kaggle is connected'); });
  const disconnect = useAction('kaggle.disconnect', () => toast('Kaggle is disconnected'));
  return (
    <App name="Hackathons and Kaggle" on={settings.hackathonsOn} state={settings.hackathonsOn ? 'On' : 'Off'}>
      <Switch label="Look for new hackathons" hint="Once every 24 hours." on={settings.hackathonsOn} onChange={(hackathonsOn) => update.mutate({ hackathonsOn })} />
      <Switch label="Ideas by your agent" hint="Project ideas for new hackathons. Uses up to one call from your plan a day." on={settings.hackathonIdeas} onChange={(hackathonIdeas) => update.mutate({ hackathonIdeas })} />
      {state && <Sources list={state.sources} />}
      {kaggle?.connected ? <><Synced sync={kaggle.sync} /><div className="actions"><span>Kaggle marks the competitions you have entered.</span><button type="button" onClick={() => disconnect.mutate(undefined)}>Disconnect Kaggle</button></div></> : (
        <details><summary>Connect Kaggle</summary>
          <form className="fields" onSubmit={(e) => { e.preventDefault(); connect.mutate(token.trim()); }}>
            <label>Kaggle API token<input type="password" required value={token} autoComplete="off" onChange={(e) => setToken(e.target.value)} /></label>
            <p className="hint">On kaggle.com, open Settings, then API, and create a token. Paste the token, or everything inside kaggle.json. Cobalt keeps it encrypted by Windows on this PC and sends it only to kaggle.com.</p>
            <div className="actions"><button type="submit" className="primary" disabled={connect.isPending || token.trim().length < 10}>{connect.isPending ? 'Checking' : 'Connect Kaggle'}</button></div>
          </form>
        </details>
      )}
      <p className="hint">Devpost, Unstop and Devfolio offer no way to read what you joined there, so mark those in Cobalt yourself.</p>
    </App>
  );
}

function YouTube() {
  const { data: courses } = useCall('courses.list');
  const clear = useAction('youtube.clear', () => toast('YouTube data cleared'));
  return (
    <App name="YouTube" on={Boolean(courses?.length)} state={courses?.length ? plural(courses.length, 'course') : 'No courses yet'}>
      <p>Courses play in YouTube's own player, inside Cobalt. The player is the only web page Cobalt opens, and it keeps its own cookies.</p>
      <div className="actions"><a className="button" href="#/courses">Open Courses</a><button type="button" onClick={() => clear.mutate(undefined)}>Clear YouTube cookies</button></div>
    </App>
  );
}

function JobSites() {
  const { data: platforms } = useCall('applications.platforms');
  return (
    <App name="Job sites" on={false} state="Opened in your browser">
      <p>Cobalt opens {platforms?.slice(0, 4).map((p) => p.name).join(', ')} and others in your browser, and never signs in to them. You record applications under <a href="#/jobs">Jobs</a>.</p>
    </App>
  );
}

function EditorChoice({ settings }: { settings: Settings }) {
  const { data: editors = [] } = useCall('editors.list');
  const update = useAction('settings.update');
  const pick = useAction('editors.pick', (path) => { if (path) update.mutate({ editor: path }); });
  const list = editors ?? [];
  const custom = settings.editor && !list.some((e) => e.path === settings.editor);
  return (
    <App name="Code editor" on={list.length > 0 || Boolean(settings.editor)} state={custom ? 'Chosen by you' : list[0] ? 'Found' : 'None found'}>
      <p>Exercises and coding problems open here.</p>
      <div className="actions">
        <select aria-label="Code editor" value={settings.editor} onChange={(e) => update.mutate({ editor: e.target.value })}>
          <option value="">{list[0] ? `Automatic (${list[0].name})` : 'None found, open the folder'}</option>
          {list.map((e) => <option key={e.path} value={e.path}>{e.name}</option>)}
          {custom && <option value={settings.editor}>{settings.editor}</option>}
        </select>
        <button type="button" onClick={() => pick.mutate(undefined)}>Choose another</button>
      </div>
    </App>
  );
}

function DataFolder() {
  const { data: state } = useCall('storage.state');
  const { data: backups } = useCall('storage.backups');
  const [check, setCheck] = useState<Exclude<MoveCheck, { status: 'refused' }> | null>(null);
  const [moving, setMoving] = useState<MoveProgress | null>(null);
  const open = useAction('storage.openFolder');
  const backup = useAction('storage.backupNow', () => toast('Backup saved'));
  const pick = useAction('storage.pick', (result) => { if (result?.status === 'refused') toast(result.reason, 'error'); else if (result) setCheck(result); });
  useEffect(() => window.cobalt.onMoveProgress(setMoving), []);

  const run = async () => {
    if (!check) return;
    setCheck(null);
    try {
      if (check.status === 'existing') {
        await call('storage.useExisting', check.target);
        toast(`Now using ${check.target}`);
      } else {
        setMoving({ done: 0, total: check.files });
        const { dir, oldKept } = await call('storage.move', check.target);
        toast(oldKept ? `Moved to ${dir}. The old folder could not go to the Recycle Bin, so you can delete it yourself.` : `Moved to ${dir}`);
      }
    } catch (error) { toast((error as Error).message, 'error'); }
    setMoving(null);
    await refresh();
  };

  return (
    <section>
      <h2>Data folder</h2>
      <p>Your progress, notes, applications, maps and exercise files are all in one folder. Notes are plain Markdown files, so Obsidian can open them too.</p>
      <p><code className="path-text">{state?.dir}</code></p>
      <div className="actions">
        <button type="button" onClick={() => open.mutate(undefined)}>Open folder</button>
        <button type="button" onClick={() => pick.mutate(undefined)}>Change location</button>
        <button type="button" onClick={() => backup.mutate(undefined)}>Back up now</button>
      </div>
      <p className="hint">{backups?.length ? `${plural(backups.length, 'backup')} kept, up to 14.` : 'No backups yet.'} One is made each day you open Cobalt.</p>
      {check?.status === 'ok' && <Confirm title="Move your data?" text={`${plural(check.files, 'file')} (${size(check.bytes)}) will move to ${check.target}. Every file is checked before the old folder goes to the Recycle Bin. Close exercise files in your editor first.`} action="Move data" onConfirm={() => void run()} onClose={() => setCheck(null)} />}
      {check?.status === 'existing' && <Confirm title="Use this data?" text={`${check.target} already holds Cobalt data. Cobalt will switch to it. Your current folder stays where it is.`} action="Use this folder" onConfirm={() => void run()} onClose={() => setCheck(null)} />}
      {moving && <Dialog title="Moving your data" onClose={() => {}}><p>Keep Cobalt open. {moving.done} of {plural(moving.total, 'file')} checked.</p><progress value={moving.done} max={moving.total} /></Dialog>}
    </section>
  );
}
