import { _electron, expect, test as base, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Bridge } from '../../src/shared/api.ts';
import { PLAYER, withFakeClaude, writeWeb } from './web.ts';

declare global { interface Window { cobalt: Bridge } }
export { expect };

interface Opened { app: ElectronApplication; page: Page }
interface Cobalt {
  root: string;
  data: string;
  /** Extra settings for the app's surroundings, such as no internet. */
  env: Record<string, string>;
  open(): Promise<Opened>;
  /** Opens the app and gets past first run. */
  start(): Promise<Opened>;
}

/** Each test has its own PC: a data folder, settings folder and app, saved web replies and a stand-in for Claude. */
export const test = base.extend<{ cobalt: Cobalt }>({
  cobalt: async ({}, use) => {
    const root = mkdtempSync(join(tmpdir(), 'cobalt-e2e-'));
    const running = new Set<ElectronApplication>();
    const problems: string[] = [];
    const cobalt: Cobalt = {
      root, data: join(root, 'Cobalt'), env: { COBALT_REPLIES: writeWeb(join(root, 'web')) },
      async open() {
        const app = await _electron.launch({
          args: ['.', `--user-data-dir=${join(root, 'user')}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])],
          env: withFakeClaude(root, { ...process.env as Record<string, string>, COBALT_DATA_DIR: cobalt.data, ...cobalt.env }),
        });
        running.add(app);
        app.on('close', () => running.delete(app));
        // Inside the app, because a new frame can send its first request before Playwright listens to it, and would then get the real YouTube.
        await app.evaluate(async ({ app: self, session }, html) => {
          await self.whenReady();
          session.defaultSession.protocol.handle('https', (request) => (new URL(request.url).hostname === 'www.youtube-nocookie.com' ? new Response(html, { headers: { 'Content-Type': 'text/html' } }) : Response.error()));
        }, PLAYER);
        const page = await app.firstWindow();
        page.on('pageerror', (e) => problems.push(e.message));
        page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('Content Security Policy directive: "connect-src') && !m.text().startsWith('Fetch API cannot load')) problems.push(m.text()); });
        return { app, page };
      },
      async start() {
        const opened = await cobalt.open();
        await opened.page.getByRole('button', { name: 'Skip and start' }).click();
        await expect(opened.page.getByRole('heading', { name: 'Plan' })).toBeVisible();
        return opened;
      },
    };
    await use(cobalt);
    for (const app of running) await app.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    expect(problems).toEqual([]);
  },
});

export const RAG = 'phases/11-llm-engineering/06-rag';
export const go = (page: Page, hash: string) => page.evaluate((h) => { location.hash = h; }, hash);
export const choosing = (app: ElectronApplication, path: string) =>
  app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, path);
/** Opens one line of Connected apps, or closes it again. */
export const openApp = (page: Page, name: string) => page.locator('summary').filter({ has: page.getByRole('heading', { name, exact: true }) }).click();
/** Links open in the browser, so a test collects them instead. */
export const collectLinks = (app: ElectronApplication) =>
  app.evaluate(({ shell }) => { const g = globalThis as unknown as { opened: string[] }; g.opened = []; shell.openExternal = async (url) => { g.opened.push(url); }; });
export const openedLinks = (app: ElectronApplication) => app.evaluate(() => (globalThis as unknown as { opened: string[] }).opened);
/** Writes in the note beside the page and waits until it is on disk. */
export async function writeNote(page: Page, text: string): Promise<void> {
  const note = page.getByRole('complementary', { name: 'Your note' });
  await note.getByRole('textbox', { name: 'Note' }).fill(text);
  await expect(note.getByRole('status')).toHaveText('Saved');
}
