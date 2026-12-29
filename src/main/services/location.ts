import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statfsSync, statSync } from 'node:fs';
import { copyFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { MoveCheck } from '../../shared/types.ts';
import { writeFileAtomic } from './files.ts';

export const DB_NAME = 'cobalt.db';
const SPARE_BYTES = 50 * 1024 * 1024;

export type Resolved = { status: 'ready' | 'new' | 'missing'; dir: string };

export interface MoveHooks {
  /** Releases every file in the folder. */
  close(): void;
  /** Opens the folder now in use, whether or not the move worked. */
  open(dir: string): void;
  /** Sends the old folder to the Recycle Bin. */
  discard(dir: string): Promise<void>;
  onProgress?(done: number, total: number): void;
  copy?(from: string, to: string): Promise<void>;
}

/** Remembers which folder holds the owner's data, and moves it safely. */
export class DataLocation {
  readonly #pointer: string;
  readonly #fallback: string;

  constructor(pointerFile: string, defaultDir: string) {
    this.#pointer = pointerFile;
    this.#fallback = defaultDir;
  }

  resolve(): Resolved {
    const saved = this.#read();
    if (saved) return { status: existsSync(join(saved, DB_NAME)) ? 'ready' : 'missing', dir: saved };
    if (existsSync(join(this.#fallback, DB_NAME))) return { status: 'ready', dir: this.#fallback };
    // An unreadable record means there was data somewhere, so ask before starting empty.
    return { status: existsSync(this.#pointer) ? 'missing' : 'new', dir: this.#fallback };
  }

  use(dir: string): void {
    writeFileAtomic(this.#pointer, JSON.stringify({ dataDir: dir }, null, 2));
  }

  #read(): string | null {
    if (!existsSync(this.#pointer)) return null;
    try {
      const { dataDir } = JSON.parse(readFileSync(this.#pointer, 'utf8')) as { dataDir?: unknown };
      return typeof dataDir === 'string' && isAbsolute(dataDir) ? dataDir : null;
    } catch {
      return null;
    }
  }

  /** Checks a chosen folder. If it holds other files, a "Cobalt" folder inside it is used. */
  check(chosen: string): MoveCheck {
    const current = this.resolve().dir;
    const source = existsSync(current) ? realpathSync(current) : resolve(current);
    let target = resolve(chosen);
    const refuse = (reason: string): MoveCheck => ({ status: 'refused', target, reason });
    if (existsSync(target) && !statSync(target).isDirectory()) return refuse('That is a file. Choose a folder.');
    if (hasFiles(target) && !existsSync(join(target, DB_NAME)) && !samePath(target, source)) target = join(target, 'Cobalt');
    const real = existsSync(target) ? realpathSync(target) : join(realpathSync(nearestExisting(target)), relative(nearestExisting(target), target));
    if (samePath(real, source)) return refuse('Your data is already in this folder.');
    if (isInside(real, source)) return refuse('Choose a folder outside the current data folder.');
    if (isInside(source, real)) return refuse('The current data folder is inside this one. Choose a different folder.');
    if (existsSync(join(target, DB_NAME))) return { status: 'existing', target };
    if (hasFiles(target)) return refuse(`${target} already holds other files. Choose an empty folder.`);

    const files = existsSync(source) ? listFiles(source) : [];
    const bytes = files.reduce((sum, f) => sum + statSync(join(source, f)).size, 0);
    const disk = statfsSync(nearestExisting(target));
    if (disk.bavail * disk.bsize < bytes + SPARE_BYTES) return refuse('There is not enough free space on that drive.');
    return { status: 'ok', target, bytes, files: files.length };
  }

  /** Copies, verifies, switches, then discards the original. Before the switch, any failure leaves the original in use. */
  async move(chosen: string, hooks: MoveHooks): Promise<{ dir: string; oldKept: boolean }> {
    const check = this.check(chosen);
    if (check.status !== 'ok') throw new Error(check.status === 'refused' ? check.reason : 'That folder already holds Cobalt data.');
    const source = this.resolve().dir;
    const { target } = check;
    const copy = hooks.copy ?? copyFile;
    const created = firstMissing(target);

    hooks.close();
    try {
      // The database goes last and under another name, so a half-finished copy never looks like real data.
      const files = listFiles(source).sort((a, b) => Number(a === DB_NAME) - Number(b === DB_NAME));
      mkdirSync(target, { recursive: true });
      let done = 0;
      for (const file of files) {
        mkdirSync(dirname(join(target, file)), { recursive: true });
        const arriving = join(target, file === DB_NAME ? `${file}.moving` : file);
        await copy(join(source, file), arriving);
        if ((await hash(join(source, file))) !== (await hash(arriving))) throw new Error(`${file} did not copy correctly.`);
        if (file === DB_NAME) renameSync(arriving, join(target, file));
        hooks.onProgress?.(++done, files.length);
      }
      if (!existsSync(join(target, DB_NAME))) throw new Error('The database was not copied.');
      this.use(target);
    } catch (error) {
      // The target was empty or absent, so everything in it came from this move.
      if (created) rmSync(created, { recursive: true, force: true });
      else for (const name of readdirSync(target)) rmSync(join(target, name), { recursive: true, force: true });
      hooks.open(source);
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Your data was not moved and is still in ${source}. ${message}`, { cause: error });
    }

    hooks.open(target);
    try {
      await hooks.discard(source);
      return { dir: target, oldKept: false };
    } catch {
      return { dir: target, oldKept: true };
    }
  }
}

const hasFiles = (dir: string) => existsSync(dir) && readdirSync(dir).length > 0;

function listFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => relative(dir, join(e.parentPath, e.name)));
}

function nearestExisting(path: string): string {
  let current = path;
  while (!existsSync(current)) {
    const parent = dirname(current);
    if (parent === current) throw new Error(`${path} is not available. Is the drive connected?`);
    current = parent;
  }
  return current;
}

function firstMissing(path: string): string | null {
  if (existsSync(path)) return null;
  let current = path;
  while (!existsSync(dirname(current))) current = dirname(current);
  return current;
}

const fold = (path: string) => (process.platform === 'win32' ? path.toLowerCase() : path);
const samePath = (a: string, b: string) => fold(resolve(a)) === fold(resolve(b));
const isInside = (child: string, parent: string) => fold(child).startsWith(fold(parent.endsWith(sep) ? parent : parent + sep));

function hash(file: string): Promise<string> {
  return new Promise((done, fail) => {
    const sum = createHash('sha256');
    createReadStream(file).on('data', (chunk) => sum.update(chunk)).on('end', () => done(sum.digest('hex'))).on('error', fail);
  });
}
