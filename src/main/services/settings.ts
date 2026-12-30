import type { Settings } from '../../shared/types.ts';
import type { Db } from './database.ts';

export const DEFAULT_SETTINGS: Settings = {
  onboarded: false,
  role: 'applied-ai-engineer',
  maxLevel: 3,
  interviewOn: null,
  minutesPerDay: 120,
  theme: 'dark',
  editor: '',
  claudePath: '',
  foundations: [],
  leetcodeInPlan: true,
  todayFollows: 'curriculum',
  leetcodeUser: '',
  newsOn: true,
  newsSummaries: true,
  updatesOn: true,
  hackathonsOn: true,
  hackathonIdeas: true,
  claudeNotes: true,
  claudeJobs: true,
  claudeTold: false,
};

export class SettingsStore {
  readonly #db: Db;
  constructor(db: Db) { this.#db = db; }

  get(): Settings {
    const saved = this.#db.all<{ key: string; value: string }>('SELECT key, value FROM settings');
    const known = saved.filter((row) => row.key in DEFAULT_SETTINGS).map((row) => [row.key, JSON.parse(row.value) as unknown]);
    return { ...DEFAULT_SETTINGS, ...Object.fromEntries(known) };
  }

  update(changes: Partial<Settings>): Settings {
    this.#db.tx(() => {
      for (const [key, value] of Object.entries(changes)) {
        if (value === undefined || !(key in DEFAULT_SETTINGS)) continue;
        this.#db.run('INSERT INTO settings VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value));
      }
    });
    return this.get();
  }
}
