import { mkdirSync } from 'node:fs';
import type { StorageState } from '../shared/types.ts';
import type { ContentStore } from './services/content.ts';
import { DamagedDatabaseError, Db, listBackups, restoreBackup } from './services/database.ts';
import { createServices, type Services } from './services/index.ts';
import type { DataLocation } from './services/location.ts';
import { Online, type OnlineParts } from './services/online.ts';

/** Holds the open data folder, or the reason it could not be opened. */
export class Session {
  readonly location: DataLocation;
  readonly content: ContentStore;
  readonly #checkScript: string;
  /** True while the data folder is being moved, when closing would interrupt the copy. */
  moving = false;
  readonly #onlineParts: ((services: Services) => OnlineParts) | undefined;
  #services: Services | null = null;
  #online: Online | null = null;
  #state: StorageState = { status: 'missing', dir: '' };

  constructor(parts: { location: DataLocation; content: ContentStore; checkScript: string; online?: (services: Services) => OnlineParts }) {
    this.location = parts.location;
    this.content = parts.content;
    this.#checkScript = parts.checkScript;
    this.#onlineParts = parts.online;
  }

  get state(): StorageState { return this.#state; }

  get services(): Services {
    if (!this.#services) throw new Error('Your data folder is not open.');
    return this.#services;
  }

  /** The parts that need the internet, for the same folder. */
  get online(): Online {
    if (!this.#online) throw new Error('Your data folder is not open.');
    return this.#online;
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
      if (this.#onlineParts) this.#online = new Online(this.#services, this.#onlineParts(this.#services));
      this.location.use(dir);
      // A full disk must not lock the owner out of the data that is there.
      try { db.backupOncePerDay(); } catch (error) { console.error('daily backup:', error); }
      return (this.#state = { status: 'ready', dir });
    } catch (error) {
      if (!(error instanceof DamagedDatabaseError)) throw error;
      return (this.#state = { status: 'damaged', dir, backups: listBackups(dir) });
    }
  }

  /** Changes to another folder with Cobalt data. If it cannot be opened, the folder in use stays open. */
  switchTo(dir: string): StorageState {
    if (this.#state.status !== 'ready') return this.open(dir);
    const current = this.#state.dir;
    try {
      if (this.open(dir).status === 'damaged') throw new Error(`The data in ${dir} is damaged, so Cobalt still uses ${current}.`);
      return this.#state;
    } catch (error) {
      this.open(current);
      throw error;
    }
  }

  restore(backup: string): StorageState {
    const { dir } = this.#state;
    this.close();
    restoreBackup(dir, backup);
    return this.open(dir);
  }

  /** Runs whatever update is due. Does nothing while the folder is closed or moving. */
  refresh(): void { if (!this.moving) void this.#online?.refresh(); }

  close(): void {
    this.#online?.close();
    this.#online = null;
    this.#services?.db.close();
    this.#services = null;
  }
}
