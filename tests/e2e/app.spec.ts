import { _electron, expect, test as base, type ElectronApplication, type Page } from '@playwright/test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Bridge } from '../../src/shared/api.ts';

declare global { interface Window { cobalt: Bridge } }

const RAG = 'phases/11-llm-engineering/06-rag';
interface Cobalt {
  root: string;
  data: string;
  open(): Promise<{ app: ElectronApplication; page: Page }>;
  /** Opens the app and gets past first run. */
  start(): Promise<{ app: ElectronApplication; page: Page }>;
}

/** Each test has its own PC: a data folder, settings folder and app. */
const test = base.extend<{ cobalt: Cobalt }>({
  cobalt: async ({}, use) => {
    const root = mkdtempSync(join(tmpdir(), 'cobalt-e2e-'));
    const running = new Set<ElectronApplication>();
    const problems: string[] = [];
    const open = async () => {
      const app = await _electron.launch({
        args: ['.', `--user-data-dir=${join(root, 'user')}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])],
        env: { ...process.env, COBALT_DATA_DIR: join(root, 'Cobalt') } as Record<string, string>,
      });
      running.add(app);
      app.on('close', () => running.delete(app));
      const page = await app.firstWindow();
      page.on('pageerror', (e) => problems.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('Content Security Policy directive: "connect-src') && !m.text().startsWith('Fetch API cannot load')) problems.push(m.text()); });
      return { app, page };
    };
    const start = async () => {
      const opened = await open();
      await opened.page.getByRole('button', { name: 'Skip and start' }).click();
      await expect(opened.page.getByRole('heading', { name: 'Plan' })).toBeVisible();
      return opened;
    };
    await use({ root, data: join(root, 'Cobalt'), open, start });
    for (const app of running) await app.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    expect(problems).toEqual([]);
  },
});

const go = (page: Page, hash: string) => page.evaluate((h) => { location.hash = h; }, hash);
const today = (page: Page) => page.locator('.grid-weeks button[tabindex="0"]');
const choosing = (app: ElectronApplication, path: string) =>
  app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, path);
const correct = (page: Page, id: string) =>
  page.evaluate(async (i) => { const r = await window.cobalt.call('content.lesson', i); return r.ok ? (r.value as { quiz: { options: string[]; correct: number }[] }).quiz.map((q) => q.correct) : []; }, id);

test('first run: the placement quiz builds a path', async ({ cobalt }) => {
  const { page } = await cobalt.open();
  await page.getByLabel('Role').selectOption({ label: 'Agentic AI engineer' });
  await page.getByRole('button', { name: 'Take the quiz' }).click();
  for (let i = 1; i <= 20; i++) {
    await expect(page.getByText(`question ${i} of 20`)).toBeVisible();
    await page.getByRole('button', { name: "I don't know" }).click();
  }
  await expect(page.getByText('0 of 4')).toHaveCount(5);
  await page.getByRole('button', { name: 'Build my path' }).click();
  await go(page, '#/roadmap');
  await expect(page.getByRole('heading', { name: 'Foundations' })).toBeVisible();
  await expect(page.locator('[aria-current="step"]')).toContainText('Git');
});

test('a level: read, pass the quiz, answer, earn the stars, and keep them after a restart', async ({ cobalt }) => {
  const { app, page } = await cobalt.start();
  await expect(today(page)).toHaveClass('shade-0');
  await go(page, `#/lesson/${RAG}`);

  // A real figure and diagram are drawn on the way down.
  await page.locator('.figure').first().scrollIntoViewIfNeeded();
  await expect(page.frameLocator('.figure iframe').first().getByText('chunks', { exact: true })).toBeVisible();
  await page.locator('.diagram').first().scrollIntoViewIfNeeded();
  await expect(page.locator('.diagram svg').first()).toBeVisible();

  await page.getByRole('button', { name: 'I have read the notes' }).click();
  const answers = await correct(page, RAG);
  for (const [i, answer] of answers.entries()) await page.locator('.quiz li').nth(i).getByRole('radio').nth(answer).check();
  await page.getByRole('button', { name: 'Check answers' }).click();
  await expect(page.getByText('5 of 5. Star earned.')).toBeVisible();

  await page.getByRole('tab', { name: /Interview questions/ }).click();
  for (let i = 0; i < 3; i++) {
    const card = page.locator('.question').nth(i);
    await card.getByLabel('Your answer').fill('My points');
    await card.getByRole('button', { name: 'Show the answer' }).click();
    await card.getByRole('button', { name: i === 0 ? 'Missed it' : 'Solid' }).click();
  }
  await expect(page.getByText(/^Level complete/)).toBeVisible();
  await go(page, '#/today');
  await expect(today(page)).toHaveClass('shade-3');
  await page.getByLabel('Daily log').fill('Chunk overlap matters.');
  await app.close();

  const { page: again } = await cobalt.open();
  await expect(again.getByLabel('Daily log')).toHaveValue('Chunk overlap matters.');
  await expect(today(again)).toHaveClass('shade-3');
  await go(again, '#/roadmap');
  await expect(again.getByRole('link', { name: /RAG.*complete/ }).getByRole('img', { name: '3 of 3 stars' })).toBeVisible();
});

test('applications: add from a link, change status, see the next step on Today', async ({ cobalt }) => {
  const { app, page } = await cobalt.start();
  await go(page, '#/applications');
  await page.getByLabel('Add an application').fill('https://www.naukri.com/job-listings-ai-engineer-acme-123');
  await page.getByRole('button', { name: 'Add', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Site')).toHaveValue('1');
  await dialog.getByRole('textbox', { name: 'Company' }).fill('Acme');
  await dialog.getByRole('textbox', { name: 'Role' }).fill('AI Engineer');
  await dialog.getByLabel('Next step', { exact: true }).fill('Prepare for the first call');
  await dialog.getByLabel('Next step on').fill('2026-01-02');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  const naukri = page.getByRole('region', { name: 'Naukri' });
  await naukri.getByLabel('Status for Acme').selectOption('interview');
  await go(page, '#/today');
  await page.getByRole('link', { name: /Acme.*first call/ }).click();
  await expect(page.getByRole('dialog').getByLabel('Status')).toHaveValue('interview');
  await page.keyboard.press('Escape');

  // The same search opens on each chosen site, in the browser and not in the app.
  await app.evaluate(({ shell }) => { const g = globalThis as unknown as { opened: string[] }; g.opened = []; shell.openExternal = async (url) => { g.opened.push(url); }; });
  await page.getByLabel('City').fill('Pune');
  await page.getByRole('button', { name: 'Open searches' }).click();
  await expect(page.getByText('Opened 3 sites in your browser')).toBeVisible();
  expect(await app.evaluate(() => (globalThis as unknown as { opened: string[] }).opened[0])).toBe('https://www.naukri.com/applied-ai-engineer-jobs-in-pune');

  const file = join(cobalt.root, 'Job Applications.csv');
  writeFileSync(file, 'Application Date,Company Name,Job Title,Job Url\n"12/20/25, 9:14 AM",Beta,ML Engineer,https://www.linkedin.com/jobs/view/2\n');
  await choosing(app, file);
  await page.getByRole('button', { name: 'Import CSV' }).click();
  await page.getByRole('button', { name: 'Choose file' }).click();
  await expect(page.getByText('1 application added.')).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('region', { name: 'LinkedIn' }).getByRole('button', { name: 'Beta' })).toBeVisible();
});

test('my maps: drag items in, connect them, and find them again', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await go(page, '#/maps');
  await page.getByRole('button', { name: 'New map' }).click();
  await page.getByLabel('Name').fill('Week one');
  await page.getByRole('button', { name: 'Create map' }).click();
  const canvas = page.locator('.map-canvas');
  await page.getByRole('button', { name: 'New note' }).dragTo(canvas, { targetPosition: { x: 260, y: 160 } });
  await page.getByLabel('Text', { exact: true }).fill('Revise attention');
  await page.getByRole('button', { name: 'RAG', exact: true }).dragTo(canvas, { targetPosition: { x: 260, y: 380 } });
  await expect(page.locator('.map-node')).toHaveCount(2);
  const from = page.locator('.react-flow__node', { hasText: 'Revise' }).locator('.source');
  const to = page.locator('.react-flow__node', { hasText: 'RAG' }).locator('.target');
  const [a, b] = [(await from.boundingBox())!, (await to.boundingBox())!];
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect(page.locator('.react-flow__edge')).toHaveCount(1);
  await page.locator('.map-node', { hasText: 'Revise' }).getByRole('checkbox').check();
  // Leaving at once must still save.
  await go(page, '#/maps');
  await expect(page.getByText('1 of 2 items done')).toBeVisible();
  await page.getByRole('link', { name: /Week one/ }).click();
  await expect(page.locator('.react-flow__edge')).toHaveCount(1);
  await expect(page.locator('.map-node')).toHaveCount(2);
});

test('the data folder moves to another place with everything in it', async ({ cobalt }) => {
  const { app, page } = await cobalt.start();
  await page.getByLabel('Daily log').fill('Before the move');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  const drive = join(cobalt.root, 'D');
  mkdirSync(drive);
  writeFileSync(join(drive, 'photo.jpg'), 'not ours');
  await choosing(app, drive);
  await go(page, '#/settings');
  await page.getByRole('button', { name: 'Change location' }).click();
  await page.getByRole('button', { name: 'Move data' }).click();
  await expect(page.locator('.path-text')).toHaveText(join(drive, 'Cobalt'));
  expect(existsSync(join(drive, 'Cobalt', 'cobalt.db'))).toBe(true);
  expect(readFileSync(join(drive, 'photo.jpg'), 'utf8')).toBe('not ours');
  await app.close();
  const { page: again } = await cobalt.open();
  await expect(again.getByLabel('Daily log')).toHaveValue('Before the move');
});

test('a missing data folder is reported, never replaced', async ({ cobalt }) => {
  const { app, page } = await cobalt.start();
  await page.getByLabel('Daily log').fill('Still here');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await app.close();
  renameSync(cobalt.data, `${cobalt.data}-unplugged`);
  const { page: missing } = await cobalt.open();
  await expect(missing.getByRole('heading', { name: 'Your data folder is missing' })).toBeVisible();
  expect(existsSync(cobalt.data)).toBe(false);
  renameSync(`${cobalt.data}-unplugged`, cobalt.data);
  await missing.getByRole('button', { name: 'Try again' }).click();
  await expect(missing.getByLabel('Daily log')).toHaveValue('Still here');
});

test('a damaged database is restored from a backup', async ({ cobalt }) => {
  const { app, page } = await cobalt.start();
  await go(page, '#/settings');
  await page.getByRole('button', { name: 'Back up now' }).click();
  await expect(page.getByText('Backup saved')).toBeVisible();
  await app.close();
  writeFileSync(join(cobalt.data, 'cobalt.db'), 'x'.repeat(9000));
  const { page: damaged } = await cobalt.open();
  await expect(damaged.getByRole('heading', { name: 'Your data file is damaged' })).toBeVisible();
  await damaged.getByRole('button', { name: 'Restore' }).first().click();
  await expect(damaged.getByRole('heading', { name: 'Plan' })).toBeVisible();
  expect(readdirSync(join(cobalt.data, 'backups')).some((f) => f.startsWith('replaced-'))).toBe(true);
});

test('the window is sealed: no Node, no web, no other pages', async ({ cobalt }) => {
  const { app, page } = await cobalt.start();
  const start = page.url();
  const inside = await page.evaluate(async () => ({
    node: typeof (globalThis as { process?: unknown }).process,
    fetch: await fetch('https://example.com').then(() => 'reached', () => 'blocked'),
    outside: await fetch('cobalt://content/index.json').then((r) => r.status, () => 'blocked'),
    popup: window.open('https://example.com'),
    unknown: await window.cobalt.call('__proto__', null),
    badInput: await window.cobalt.call('today.writeLog', { day: '../../x', text: '' }),
    badLink: await window.cobalt.call('app.openLink', 'file:///etc/passwd'),
  }));
  expect(inside).toMatchObject({ node: 'undefined', fetch: 'blocked', popup: null, unknown: { ok: false }, badInput: { ok: false }, badLink: { ok: false } });
  expect([404, 'blocked']).toContain(inside.outside);
  await page.evaluate(() => { location.href = 'https://example.com'; });
  await page.waitForTimeout(300);
  expect(page.url()).toBe(start);
  expect(app.windows()).toHaveLength(1);
});

test('search opens a lesson from the keyboard', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await page.keyboard.press('Control+k');
  await page.keyboard.type('self-attention from');
  await expect(page.getByRole('option').first()).toContainText('Self-Attention from Scratch');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: /Self-Attention/ })).toBeVisible();
});
