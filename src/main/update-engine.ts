import updater from 'electron-updater';
import type { UpdateEngine } from './services/app-updates.ts';

/** Reads releases from this app's own GitHub page, whose address is built into the installer. Each download is checked against its published checksum. */
export function githubEngine(): UpdateEngine {
  const engine = new updater.NsisUpdater();
  engine.autoDownload = false;
  engine.autoInstallOnAppQuit = false;
  engine.allowDowngrade = false;
  engine.logger = null;
  engine.on('error', () => { /* Each call below reports its own failure. */ });
  return {
    async check() {
      const found = await engine.checkForUpdates();
      return found?.isUpdateAvailable ? found.updateInfo.version : null;
    },
    async download(tell) {
      const listen = ({ percent }: { percent: number }) => tell(percent);
      engine.on('download-progress', listen);
      try { await engine.downloadUpdate(); } finally { engine.off('download-progress', listen); }
    },
    // Silent, into the same folder, and opens Cobalt again.
    install: () => engine.quitAndInstall(true, true),
  };
}

/** Stands in for GitHub in tests. */
export function pretendEngine(version: string, quit: () => void): UpdateEngine {
  const wait = () => new Promise((done) => setTimeout(done, 150));
  return {
    check: async () => { await wait(); return version || null; },
    download: async (tell) => { for (const p of [25, 50, 75, 100]) { await wait(); tell(p); } },
    install: quit,
  };
}
