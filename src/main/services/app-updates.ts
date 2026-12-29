import type { UpdateState } from '../../shared/types.ts';
import type { Clock } from './activity.ts';

const EVERY = 6 * 60 * 60_000;

/** What actually reaches GitHub and runs the installer. */
export interface UpdateEngine {
  /** The newer version, or null when this is the newest. */
  check(): Promise<string | null>;
  download(tell: (percent: number) => void): Promise<void>;
  install(): void;
}

/** Looks for a newer Cobalt. It downloads and installs only when the owner says so. */
export class AppUpdates {
  readonly #engine: UpdateEngine | null;
  readonly #allowed: () => boolean;
  readonly #now: Clock;
  readonly #emit: (state: UpdateState) => void;
  #state: UpdateState;
  #lookedAt = -Infinity;
  #busy: Promise<UpdateState> | null = null;

  constructor(parts: { version: string; engine: UpdateEngine | null; allowed: () => boolean; now: Clock; emit: (state: UpdateState) => void }) {
    this.#engine = parts.engine;
    this.#allowed = parts.allowed;
    this.#now = parts.now;
    this.#emit = parts.emit;
    this.#state = { status: parts.engine ? 'idle' : 'unsupported', current: parts.version, version: '', percent: 0, message: '', checkedAt: null };
  }

  get state(): UpdateState { return this.#state; }

  check(): Promise<UpdateState> { return this.#look(false); }

  async checkIfDue(): Promise<void> {
    if (this.#allowed() && this.#now().getTime() - this.#lookedAt >= EVERY) await this.#look(true);
  }

  download(): Promise<UpdateState> {
    const engine = this.#engine;
    if (!engine || this.#busy || this.#state.status !== 'available') return this.#busy ?? Promise.resolve(this.#state);
    return this.#alone(async () => {
      let last = -1;
      this.#set({ status: 'downloading', percent: 0, message: '' });
      last = 0;
      try {
        await engine.download((p) => {
          const percent = Math.min(100, Math.floor(p));
          if (percent <= last) return;
          last = percent;
          this.#set({ percent });
        });
        this.#set({ status: 'ready', percent: 100 });
      } catch (error) {
        console.error('update download:', error);
        this.#set({ status: 'available', percent: 0, message: plain(error) });
      }
    });
  }

  install(): void {
    if (!this.#engine || this.#state.status !== 'ready') throw new Error('The update has not been downloaded yet.');
    this.#engine.install();
  }

  #look(quiet: boolean): Promise<UpdateState> {
    const engine = this.#engine;
    if (!engine || this.#busy || this.#state.status === 'ready') return this.#busy ?? Promise.resolve(this.#state);
    return this.#alone(async () => {
      const before = this.#state;
      this.#lookedAt = this.#now().getTime();
      this.#set({ status: 'checking', message: '' });
      try {
        const version = await engine.check();
        this.#set({ status: version ? 'available' : 'current', version: version ?? '', checkedAt: this.#now().toISOString() });
      } catch (error) {
        console.error('update check:', error);
        this.#set(quiet ? before : { status: 'error', message: plain(error) });
      }
    });
  }

  #alone(work: () => Promise<void>): Promise<UpdateState> {
    this.#busy = work().then(() => this.#state).finally(() => { this.#busy = null; });
    return this.#busy;
  }

  #set(changes: Partial<UpdateState>) {
    this.#state = { ...this.#state, ...changes };
    this.#emit(this.#state);
  }
}

function plain(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  if (/checksum|sha512/i.test(text)) return 'The download was damaged, so it was thrown away. Try again.';
  if (/ERR_|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|timed? ?out|network/i.test(text)) return 'GitHub could not be reached. Check your internet connection.';
  if (/ENOSPC/.test(text)) return 'There is not enough free disk space for the update.';
  if (/\b(403|429)\b/.test(text)) return 'GitHub is busy. Try again in an hour.';
  return 'GitHub did not answer as expected. Try again later.';
}
