/**
 * Updates a really installed app, the way its owner would, from a folder of new installer files.
 * Usage: node tools/check-update.ts <Cobalt.exe> <folder> <version>
 */
import { chromium, type Browser } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdtempSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';

const [exe = '', folder = '', version = ''] = process.argv.slice(2);
if (!existsSync(exe) || !existsSync(join(folder, 'latest.yml')) || !version) throw new Error('Usage: check-update.ts <Cobalt.exe> <folder> <version>');

// Stands in for the release page. The app itself is unchanged; only the address beside it is.
const server = createServer((request, reply) => {
  const file = join(folder, basename(new URL(request.url ?? '/', 'http://x').pathname));
  if (!existsSync(file) || !statSync(file).isFile()) return void reply.writeHead(404).end();
  const { size } = statSync(file);
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '');
  const start = Number(range?.[1] ?? 0);
  const end = range?.[2] ? Number(range[2]) : size - 1;
  reply.writeHead(range ? 206 : 200, { 'Content-Length': end - start + 1, ...(range ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}) });
  createReadStream(file, { start, end }).pipe(reply);
});
await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
writeFileSync(join(dirname(exe), 'resources', 'app-update.yml'), `provider: generic\nurl: http://127.0.0.1:${(server.address() as { port: number }).port}\nupdaterCacheDirName: cobalt-updater\n`);

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const powershell = (command: string) => execFileSync('powershell', ['-NoProfile', '-Command', command], { encoding: 'utf8' }).trim();
const installed = () => { try { return powershell(`(Get-Item '${exe}').VersionInfo.ProductVersion`); } catch { return ''; } };
const running = () => powershell(`@(Get-Process Cobalt -ErrorAction SilentlyContinue | Where-Object Path -eq '${exe}').Count`) !== '0';

const root = mkdtempSync(join(tmpdir(), 'cobalt-update-'));
const port = 9336;
const child = spawn(exe, [`--remote-debugging-port=${port}`, `--user-data-dir=${join(root, 'user')}`], { env: { ...process.env, COBALT_DATA_DIR: join(root, 'Cobalt') }, stdio: 'inherit' });
const ended = new Promise<void>((done) => child.once('exit', () => done()));
try {
  let browser: Browser | undefined;
  for (let i = 0; !browser; i++) {
    try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`); } catch (error) { if (i > 60) throw error; await wait(500); }
  }
  const context = browser.contexts()[0]!;
  const page = context.pages()[0] ?? (await context.waitForEvent('page'));
  await page.getByRole('button', { name: 'Skip and start' }).click();
  await page.evaluate(() => { location.hash = '#/settings'; });
  await page.getByText(`Version ${version} is out.`).waitFor();
  await page.getByRole('button', { name: 'Download update' }).click();
  const restart = page.getByRole('button', { name: 'Restart and update' });
  await restart.waitFor({ timeout: 120_000 });
  await page.screenshot({ path: 'installed-update.png' });
  await restart.click({ noWaitAfter: true });
  await Promise.race([ended, wait(30_000).then(() => { throw new Error('The old version did not close.'); })]);
  for (let i = 0; !(installed().startsWith(version) && running()); i++) {
    if (i > 60) throw new Error(`After two minutes the installed version is "${installed()}" and it is ${running() ? 'running' : 'not running'}.`);
    await wait(2000);
  }
  console.log(`The app updated itself to ${version} and opened again.`);
  await wait(3000);
  powershell(`Get-Process Cobalt -ErrorAction SilentlyContinue | Where-Object Path -eq '${exe}' | Stop-Process -Force`);
  await wait(1000);
  process.exit(0);
} catch (error) {
  console.error(error);
  child.kill();
  process.exit(1);
}
