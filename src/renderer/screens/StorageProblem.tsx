import type { StorageState } from '../../shared/types.ts';
import { call, refresh, toast, useAction } from '../lib.ts';

const backupDate = (name: string) => {
  const m = name.match(/(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})/);
  return m ? new Date(`${m[1]}T${m[2]}:${m[3]}:${m[4]}Z`).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : name;
};

/** Shown when the data folder is gone or unreadable. Nothing is replaced without a choice here. */
export function StorageProblem({ state }: { state: Exclude<StorageState, { status: 'ready' }> }) {
  const retry = useAction('storage.retry');
  const restore = useAction('storage.restore');
  const fresh = useAction('storage.startFresh');
  const choose = async () => {
    try {
      const check = await call('storage.pick');
      if (!check) return;
      if (check.status === 'refused') return toast(check.reason, 'error');
      if (check.status === 'existing') await call('storage.useExisting', check.target);
      else await call('storage.startFresh', check.target);
      await refresh();
    } catch (error) { toast((error as Error).message, 'error'); }
  };

  if (state.status === 'missing') return (
    <main className="problem">
      <h1>Your data folder is missing</h1>
      <p>Cobalt keeps your progress in <code>{state.dir}</code>, and that folder is not there now. If it is on another drive, connect the drive and try again.</p>
      <div className="actions">
        <button type="button" className="primary" onClick={() => retry.mutate(undefined)}>Try again</button>
        <button type="button" onClick={() => void choose()}>Choose a folder</button>
        <button type="button" onClick={() => fresh.mutate(undefined)}>Start with empty data here</button>
      </div>
    </main>
  );
  return (
    <main className="problem">
      <h1>Your data file is damaged</h1>
      <p>Cobalt cannot read <code>{state.dir}</code>. Restore a backup to continue. The damaged file is kept beside the backups.</p>
      {state.backups.length === 0 ? <p>There are no backups in this folder.</p> : (
        <ul className="rows">{state.backups.map((name) => <li key={name}><span>{backupDate(name)}</span><button type="button" onClick={() => restore.mutate(name)}>Restore</button></li>)}</ul>
      )}
      <div className="actions"><button type="button" onClick={() => void choose()}>Choose another folder</button></div>
    </main>
  );
}
