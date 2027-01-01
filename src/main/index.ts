import { appendFileSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, Menu, safeStorage, screen, shell } from 'electron';
import { registerBridge } from './bridge.ts';
import { offlineFetch } from './offline.ts';
import { blockNetwork, fetchSession, isYouTubePage, registerScheme, serveFiles, YOUTUBE_EMBED } from './protocol.ts';
import { AppUpdates } from './services/app-updates.ts';
import { Agents } from './services/agents.ts';
import { DEFAULT_SETTINGS } from './services/settings.ts';
import { ContentStore } from './services/content.ts';
import { Fetcher, mayFetch } from './services/fetcher.ts';
import { DataLocation } from './services/location.ts';
import { Secrets } from './services/secrets.ts';
import type { AppEvent } from '../shared/types.ts';
import { Session } from './session.ts';

const devServer = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL'];
const home = devServer ?? 'cobalt://app/index.html';
const resources = app.isPackaged ? process.resourcesPath : join(import.meta.dirname, '..', '..', 'resources');
let window: BrowserWindow | null = null;
/** Runs the installer in place of a plain exit, once the window has saved and closed. */
let installOnExit: (() => void) | null = null;

const isAppUrl = (url: string) => (devServer ? url.startsWith(devServer) : url.startsWith('cobalt://app/'));

function log(kind: string, error: unknown): void {
  const text = `${new Date().toISOString()} ${kind}: ${error instanceof Error ? error.stack : String(error)}\n`;
  try {
    const file = join(app.getPath('userData'), 'errors.log');
    mkdirSync(app.getPath('userData'), { recursive: true });
    if (existsSync(file) && statSync(file).size > 1024 * 1024) writeFileSync(file, '');
    appendFileSync(file, text);
  } catch { /* Logging must never stop the app. */ }
}

function createWindow(session: Session, updates: AppUpdates): void {
  let light = false;
  try { light = session.services.settings.get().theme === 'light'; } catch { /* The folder is missing, which the window explains. */ }
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  window = new BrowserWindow({
    width: Math.min(1440, width), height: Math.min(920, height), minWidth: 1024, minHeight: 640,
    show: false, backgroundColor: light ? '#ffffff' : '#262624', title: 'Cobalt',
    webPreferences: { preload: join(import.meta.dirname, '../preload/index.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  window.once('ready-to-show', () => window?.show());
  finishSavingBeforeClose(window, session);
  window.on('closed', () => { window = null; });
  // Opening the app and coming back to it are the two moments when an update may be due.
  const lookAround = () => { session.refresh(); void updates.checkIfDue(); };
  window.on('focus', lookAround);
  window.webContents.once('did-finish-load', lookAround);
  void window.loadURL(home);
}

/** Gives the interface a moment to save what was just typed. Closing a second time always works. */
function finishSavingBeforeClose(target: BrowserWindow, session: Session): void {
  let asked = false;
  target.on('close', (event) => {
    if (session.moving) return event.preventDefault();
    if (asked || target.webContents.isCrashed()) return;
    event.preventDefault();
    asked = true;
    const timer = setTimeout(() => finish(true), 3000);
    const answer = (e: Electron.IpcMainEvent, saved: unknown) => { if (e.sender === target.webContents) finish(saved !== false); };
    const finish = (close: boolean) => {
      clearTimeout(timer);
      ipcMain.off('closing-done', answer);
      if (!close) installOnExit = null;
      if (close && !target.isDestroyed()) target.destroy();
    };
    ipcMain.on('closing-done', answer);
    target.webContents.send('closing');
  });
}

registerScheme();
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');

if (!app.requestSingleInstanceLock()) app.quit();
else {
  process.on('uncaughtException', (error) => log('main', error));
  process.on('unhandledRejection', (error) => log('main', error));

  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });

  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(({ url, referrer }) => {
      // "Watch on YouTube" inside the player opens the browser.
      if (isYouTubePage(url) && isYouTubePage(referrer.url)) void shell.openExternal(url);
      return { action: 'deny' };
    });
    contents.on('will-frame-navigate', (event) => {
      if (event.isMainFrame ? !isAppUrl(event.url) : !event.url.startsWith('cobalt://content/figures/') && !event.url.startsWith(YOUTUBE_EMBED)) event.preventDefault();
    });
    contents.on('will-attach-webview', (event) => event.preventDefault());
    contents.on('render-process-gone', (_e, details) => {
      if (details.reason === 'clean-exit') return;
      log('window', details.reason);
      if (!contents.isDestroyed()) contents.reload();
    });
  });

  app.on('window-all-closed', () => { if (installOnExit) installOnExit(); else app.quit(); });

  void app.whenReady().then(async () => {
    app.setAppUserModelId('com.cobalt.app');
    if (app.isPackaged) Menu.setApplicationMenu(null);
    blockNetwork(devServer);
    serveFiles({ app: join(import.meta.dirname, '../renderer'), content: join(resources, 'content'), resources });

    const emit = (event: AppEvent) => { if (window && !window.isDestroyed()) window.webContents.send('event', event); };
    const secrets = new Secrets(join(app.getPath('userData'), 'secrets.json'), { available: () => safeStorage.isEncryptionAvailable(), encrypt: (t) => safeStorage.encryptString(t), decrypt: (b) => safeStorage.decryptString(b) });
    // Tests replace the internet with saved replies, and the agents with stand-ins. The installed app always uses the real ones.
    const replies = app.isPackaged ? undefined : process.env['COBALT_REPLIES'];
    const stand = app.isPackaged ? {} : { claude: process.env['COBALT_CLAUDE'], gpt: process.env['COBALT_CODEX'], gemini: process.env['COBALT_AGY'], local: process.env['COBALT_OLLAMA'] };
    const web = fetchSession(mayFetch);
    const fetcher = new Fetcher(replies === undefined ? (url, init) => web.fetch(url, init) : offlineFetch(replies));
    const agents = new Agents({
      settings: () => { try { return session.services.settings.get(); } catch { return DEFAULT_SETTINGS; } },
      log: (agent, kind, ok) => { try { const s = session.services; s.db.run('INSERT INTO claude_calls (day, kind, ok, agent) VALUES (?, ?, ?, ?)', s.today.today(), kind, ok ? 1 : 0, agent); } catch { /* The folder closed while the agent was stopping. */ } },
      stand,
    });
    const session = new Session({
      location: new DataLocation(join(app.getPath('userData'), 'location.json'), process.env['COBALT_DATA_DIR'] ?? join(app.getPath('home'), 'Cobalt')),
      content: new ContentStore(join(resources, 'content')),
      checkScript: join(resources, 'exercise-check.py'),
      online: () => ({ fetcher, agents, secrets, emit, leetSync: async (args) => (await import('./leetcode-sync.ts')).leetSync(args, replies) }),
    });
    session.start();
    app.on('will-quit', () => session.close());
    const pretend = app.isPackaged ? undefined : process.env['COBALT_UPDATE'];
    const engine = app.isPackaged && process.platform === 'win32' ? (await import('./update-engine.ts')).githubEngine()
      : pretend !== undefined ? (await import('./update-engine.ts')).pretendEngine(pretend, () => app.quit()) : null;
    const updates = new AppUpdates({
      version: app.getVersion(),
      // The window saves and closes first, so the installer never has to stop a running app.
      engine: engine && { ...engine, install: () => { installOnExit = () => { session.close(); engine.install(); setTimeout(() => app.quit(), 5000); }; window?.close(); } },
      allowed: () => { try { return session.services.settings.get().updatesOn; } catch { return false; } },
      now: () => new Date(), emit: (state) => emit({ type: 'update', state }),
    });
    registerBridge({ session, agents, secrets, updates }, () => window, (sender, url) => sender === window?.webContents && isAppUrl(url));
    createWindow(session, updates);
  }).catch((error: unknown) => {
    log('start', error);
    dialog.showErrorBox('Cobalt could not start', `${error instanceof Error ? error.message : String(error)}\n\nDetails are in ${join(app.getPath('userData'), 'errors.log')}`);
    app.quit();
  });
}

