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
  gptPath: '',
  geminiPath: '',
  agent: 'claude',
  agentModel: {},
  agentFull: false,
  foundations: [],
  leetcodeInPlan: true,
  paths: [],
  leetcodeUser: '',
  newsOn: true,
  newsSummaries: true,
  updatesOn: true,
  hackathonsOn: true,
  hackathonIdeas: true,
  claudeNotes: true,
  claudeJobs: true,
  agentsTold: [],
  shareName: '',
  shareHeadline: '',
  shareLink: '',
  jobsWhere: '',
};

export class SettingsStore {
  readonly #db: Db;
  constructor(db: Db) { this.#db = db; }

  get(): Settings {
    const saved = this.#db.all<{ key: string; value: string }>('SELECT key, value FROM settings');
    const known = saved.filter((row) => row.key in DEFAULT_SETTINGS).map((row) => [row.key, JSON.parse(row.value) as unknown]);
    const settings: Settings = { ...DEFAULT_SETTINGS, ...Object.fromEntries(known) };
    // Before setup is finished nothing has been chosen yet, so the role shown then is not kept.
    const paths = settings.onboarded ? settings.paths : [];
    return { ...settings, paths: paths.includes(settings.role) ? paths : [...paths, settings.role] };
  }

  update(changes: Partial<Settings>): Settings {
    this.#db.tx(() => {
      const before = this.get();
      // The path left behind stays in the list, so coming back to it is one step.
      const all = changes.role && !changes.paths ? { ...changes, paths: [...new Set([...(before.onboarded ? before.paths : []), changes.role])] } : changes;
      for (const [key, value] of Object.entries(all)) {
        if (value === undefined || !(key in DEFAULT_SETTINGS)) continue;
        this.#db.run('INSERT INTO settings VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value));
      }
    });
    return this.get();
  }
}
