import { localDay, type Day } from '../../shared/dates.ts';
import type { Project } from '../../shared/career.ts';
import type { Activity, Clock } from './activity.ts';
import type { ContentStore } from './content.ts';
import type { Db } from './database.ts';

interface Row { role: string; started_on: Day | null; link: string; ticks: string }

/** The portfolio project of each role, and how far its milestones are. */
export class Projects {
  readonly #db: Db;
  readonly #content: ContentStore;
  readonly #activity: Activity;
  readonly #now: Clock;
  constructor(db: Db, content: ContentStore, activity: Activity, now: Clock) { this.#db = db; this.#content = content; this.#activity = activity; this.#now = now; }

  list(): Project[] {
    const rows = new Map(this.#db.all<Row>('SELECT * FROM projects').map((r) => [r.role, r]));
    return this.#content.index.projects.map((plan) => { const row = rows.get(plan.role); return { ...plan, startedOn: row?.started_on ?? null, link: row?.link ?? '', ticks: row ? JSON.parse(row.ticks) as Project['ticks'] : {} }; });
  }

  get(role: string): Project {
    const project = this.list().find((p) => p.role === role);
    if (!project) throw new Error('There is no project for that role.');
    return project;
  }

  start(role: string): void {
    this.get(role);
    this.#db.run('INSERT INTO projects (role, started_on) VALUES (?, ?) ON CONFLICT (role) DO UPDATE SET started_on = COALESCE(started_on, excluded.started_on)', role, localDay(this.#now()));
  }

  link(role: string, link: string): void { this.start(role); this.#db.run('UPDATE projects SET link = ? WHERE role = ?', link, role); }

  /** A milestone counts once its proof is written down: a link, a number, or what someone said. */
  tick(role: string, milestone: string, proof: string | null): void {
    const project = this.get(role);
    const found = project.milestones.find((m) => m.id === milestone);
    if (!found) throw new Error('That milestone is not in the project.');
    const ref = `${role}/${milestone}`;
    this.#db.tx(() => {
      this.start(role);
      const { [milestone]: before, ...others } = project.ticks;
      const ticks = proof === null ? others : { ...others, [milestone]: { on: before?.on ?? localDay(this.#now()), proof } };
      this.#db.run('UPDATE projects SET ticks = ? WHERE role = ?', JSON.stringify(ticks), role);
      if (proof !== null && !before) this.#activity.record('milestone-done', ref, found.title);
      if (proof === null && before) this.#activity.undo('milestone-done', ref, before.on);
    });
  }
}
