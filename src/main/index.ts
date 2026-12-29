import { appendFileSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, Menu, screen } from 'electron';
import { registerBridge } from './bridge.ts';
import { blockNetwork, registerScheme, serveFiles } from './protocol.ts';
import { ContentStore } from './services/content.ts';
import { DataLocation } from './services/location.ts';
import { Session } from './session.ts';

const devServer = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL'];
const home = devServer ?? 'cobalt://app/index.html';
const resources = app.isPackaged ? process.resourcesPath : join(import.meta.dirname, '..', '..', 'resources');
let window: BrowserWindow | null = null;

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

function createWindow(session: Session): void {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  window = new BrowserWindow({
    width: Math.min(1440, width), height: Math.min(920, height), minWidth: 1024, minHeight: 640,
    show: false, backgroundColor: '#0e1420', title: 'Cobalt',
    webPreferences: { preload: join(import.meta.dirname, '../preload/index.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  window.once('ready-to-show', () => window?.show());
  finishSavingBeforeClose(window, session);
  window.on('closed', () => { window = null; });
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
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (event) => { if (!isAppUrl(event.url)) event.preventDefault(); });
    contents.on('will-attach-webview', (event) => event.preventDefault());
    contents.on('render-process-gone', (_e, details) => {
      if (details.reason === 'clean-exit') return;
      log('window', details.reason);
      if (!contents.isDestroyed()) contents.reload();
    });
  });

  app.on('window-all-closed', () => app.quit());

  void app.whenReady().then(() => {
    app.setAppUserModelId('com.cobalt.app');
    if (app.isPackaged) Menu.setApplicationMenu(null);
    blockNetwork(devServer);
    serveFiles({ app: join(import.meta.dirname, '../renderer'), content: join(resources, 'content'), resources });

    const session = new Session({
      location: new DataLocation(join(app.getPath('userData'), 'location.json'), process.env['COBALT_DATA_DIR'] ?? join(app.getPath('home'), 'Cobalt')),
      content: new ContentStore(join(resources, 'content')),
      checkScript: join(resources, 'exercise-check.py'),
    });
    session.start();
    app.on('will-quit', () => session.close());
    registerBridge(session, () => window, (sender, url) => sender === window?.webContents && isAppUrl(url));
    createWindow(session);
  }).catch((error: unknown) => {
    log('start', error);
    dialog.showErrorBox('Cobalt could not start', `${error instanceof Error ? error.message : String(error)}\n\nDetails are in ${join(app.getPath('userData'), 'errors.log')}`);
    app.quit();
  });
}

