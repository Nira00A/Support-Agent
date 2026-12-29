/** Opens the installed app as a user would and checks that its main parts work. Usage: node tools/check-installed.ts <Cobalt.exe> */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const exe = process.argv[2];
if (!exe || !existsSync(exe)) throw new Error(`Not installed at ${exe}`);
const root = mkdtempSync(join(tmpdir(), 'cobalt-installed-'));
const data = join(root, 'Cobalt');
const port = 9334;
const child = spawn(exe, [`--remote-debugging-port=${port}`, `--user-data-dir=${join(root, 'user')}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])], { env: { ...process.env, COBALT_DATA_DIR: data }, stdio: 'inherit' });
const ended = new Promise<number | null>((done) => child.once('exit', done));

try {
  let browser;
  for (let i = 0; !browser; i++) {
    try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`); } catch (error) {
      if (i > 60) throw error;
      await new Promise((done) => setTimeout(done, 500));
    }
  }
  const context = browser.contexts()[0]!;
  const page = context.pages()[0] ?? (await context.waitForEvent('page'));
  await page.getByRole('button', { name: 'Skip and start' }).click();
  await page.getByRole('heading', { name: 'Plan' }).waitFor();
  await page.screenshot({ path: 'installed-today.png' });
  await page.evaluate(() => { location.hash = '#/lesson/phases/11-llm-engineering/06-rag'; });
  await page.locator('.figure').first().scrollIntoViewIfNeeded();
  await page.frameLocator('.figure iframe').first().getByText('chunks', { exact: true }).waitFor();
  await page.evaluate(() => { location.hash = '#/roadmap'; });
  await page.locator('[aria-current="step"] .key').waitFor();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'installed-roadmap.png' });
  if (!existsSync(join(data, 'cobalt.db'))) throw new Error('No database was created.');
  void page.evaluate(() => window.close()).catch(() => {});
  const code = await Promise.race([ended, new Promise<string>((done) => setTimeout(() => done('still running'), 15_000))]);
  if (code !== 0) throw new Error(`The app did not close cleanly: ${code}`);
  console.log('The installed app works.');
  process.exit(0);
} catch (error) {
  console.error(error);
  child.kill();
  process.exit(1);
}
