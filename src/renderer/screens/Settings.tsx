import { useEffect, useState } from 'react';
import type { MoveProgress } from '../../shared/api.ts';
import type { MoveCheck, Settings } from '../../shared/types.ts';
import { Choice, Confirm, Dialog } from '../components/ui.tsx';
import { call, plural, refresh, toast, useAction, useCall } from '../lib.ts';
import { Placement, PlanFields } from './Setup.tsx';

const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

export function SettingsScreen() {
  const { data: settings, error } = useCall('settings.get');
  const { data: info } = useCall('app.info');
  const [quiz, setQuiz] = useState(false);
  const update = useAction('settings.update');
  if (error) throw error;
  if (!settings) return null;

  const changePlan = async (changes: Partial<Settings>) => {
    try {
      await call('settings.update', changes);
      await call('today.replan');
      await refresh();
    } catch (e) { toast((e as Error).message, 'error'); }
  };
  if (quiz) return <div className="page narrow"><Placement onBack={() => setQuiz(false)} onDone={(foundations) => { setQuiz(false); void changePlan({ foundations }); toast('Path updated'); }} /></div>;

  return (
    <div className="page narrow settings">
      <header className="page-head"><h1>Settings</h1></header>
      <section>
        <h2>Plan</h2>
        <PlanFields value={settings} onChange={(c) => void changePlan(c)} />
        <p className="hint">Changing these rebuilds today's plan. Progress is kept.</p>
        <div className="actions"><span>{settings.foundations.length ? `${plural(settings.foundations.length, 'foundation lesson')} on your path` : 'No foundation lessons on your path'}</span><button type="button" onClick={() => setQuiz(true)}>Take the placement quiz</button></div>
      </section>
      <section>
        <h2>Appearance</h2>
        <Choice label="Theme" value={settings.theme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} onChange={(theme) => update.mutate({ theme })} />
      </section>
      <EditorChoice settings={settings} />
      <DataFolder />
      <section>
        <h2>About</h2>
        <p>Cobalt {info?.version}. It works offline and sends nothing anywhere.</p>
        <p>Lessons, quizzes and most questions come from <button type="button" className="link" onClick={() => void call('app.openLink', info!.source)}>AI Engineering from Scratch</button> by Rohit Ghumare, under the MIT licence. Curriculum version <code>{info?.commit.slice(0, 7)}</code>.</p>
      </section>
    </div>
  );
}

function EditorChoice({ settings }: { settings: Settings }) {
  const { data: editors = [] } = useCall('editors.list');
  const update = useAction('settings.update');
  const pick = useAction('editors.pick', (path) => { if (path) update.mutate({ editor: path }); });
  const list = editors ?? [];
  const custom = settings.editor && !list.some((e) => e.path === settings.editor);
  return (
    <section>
      <h2>Code editor</h2>
      <p>Exercises open here.</p>
      <div className="actions">
        <select aria-label="Code editor" value={settings.editor} onChange={(e) => update.mutate({ editor: e.target.value })}>
          <option value="">{list[0] ? `Automatic (${list[0].name})` : 'None found, open the folder'}</option>
          {list.map((e) => <option key={e.path} value={e.path}>{e.name}</option>)}
          {custom && <option value={settings.editor}>{settings.editor}</option>}
        </select>
        <button type="button" onClick={() => pick.mutate(undefined)}>Choose another</button>
      </div>
    </section>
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
      <p>Your progress, applications, logs, maps and exercise files are all in one folder.</p>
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
