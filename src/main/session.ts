import { mkdirSync } from 'node:fs';
import type { StorageState } from '../shared/types.ts';
import type { ContentStore } from './services/content.ts';
import { DamagedDatabaseError, Db, listBackups, restoreBackup } from './services/database.ts';
import { createServices, type Services } from './services/index.ts';
import type { DataLocation } from './services/location.ts';

/** Holds the open data folder, or the reason it could not be opened. */
export class Session {
  readonly location: DataLocation;
  readonly content: ContentStore;
  readonly #checkScript: string;
  /** True while the data folder is being moved, when closing would interrupt the copy. */
  moving = false;
  #services: Services | null = null;
  #state: StorageState = { status: 'missing', dir: '' };

  constructor(parts: { location: DataLocation; content: ContentStore; checkScript: string }) {
    this.location = parts.location;
    this.content = parts.content;
    this.#checkScript = parts.checkScript;
  }

  get state(): StorageState { return this.#state; }

  get services(): Services {
    if (!this.#services) throw new Error('Your data folder is not open.');
    return this.#services;
  }

  /** Opens the saved folder. A folder that has gone missing is reported, never replaced with an empty one. */
  start(): StorageState {
    const { status, dir } = this.location.resolve();
    if (status === 'missing') {
      this.close();
      return (this.#state = { status, dir });
    }
    return this.open(dir);
  }

  open(dir: string): StorageState {
    this.close();
    try {
      mkdirSync(dir, { recursive: true });
      const db = Db.open(dir);
      this.#services = createServices({ db, content: this.content, checkScript: this.#checkScript });
      this.location.use(dir);
      db.backupOncePerDay();
      return (this.#state = { status: 'ready', dir });
    } catch (error) {
      if (!(error instanceof DamagedDatabaseError)) throw error;
      return (this.#state = { status: 'damaged', dir, backups: listBackups(dir) });
    }
  }

  restore(backup: string): StorageState {
    const { dir } = this.#state;
    this.close();
    restoreBackup(dir, backup);
    return this.open(dir);
  }

  close(): void {
    this.#services?.db.close();
    this.#services = null;
  }
}
