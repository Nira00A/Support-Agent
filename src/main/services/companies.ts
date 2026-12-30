import { addDays, daysBetween, localDay, type Day } from '../../shared/dates.ts';
import type { CompanyPlan, CompanyPlanBody, Seniority } from '../../shared/career.ts';
import type { Clock } from './activity.ts';
import type { Db } from './database.ts';

interface Row { id: number; company: string; role: string; seniority: Seniority; interview_on: Day | null; starts_on: Day; posting: string; body: string; done: string }
export const PLAN_DAYS = { usual: 7, most: 14 };

/** A plan for one company, made from its job description. */
export class Companies {
  readonly #db: Db;
  readonly #now: Clock;
  constructor(db: Db, now: Clock) { this.#db = db; this.#now = now; }

  list(): CompanyPlan[] { return this.#db.all<Row>('SELECT * FROM company_plans ORDER BY interview_on IS NULL, interview_on, id DESC').map(read); }
  get(id: number): CompanyPlan {
    const row = this.#db.get<Row>('SELECT * FROM company_plans WHERE id = ?', id);
    if (!row) throw new Error('That plan was deleted.');
    return read(row);
  }

  /** How many days there are to prepare, today included. */
  days(interviewOn: Day | null): number {
    if (!interviewOn) return PLAN_DAYS.usual;
    const left = daysBetween(localDay(this.#now()), interviewOn);
    if (left < 0) throw new Error('That interview date has passed.');
    return Math.min(PLAN_DAYS.most, Math.max(1, left));
  }

  save(p: { company: string; role: string; seniority: Seniority; interviewOn: Day | null; posting: string }, body: CompanyPlanBody): number {
    return Number(this.#db.run('INSERT INTO company_plans (company, role, seniority, interview_on, starts_on, posting, body) VALUES (?, ?, ?, ?, ?, ?, ?)', p.company, p.role, p.seniority, p.interviewOn, localDay(this.#now()), p.posting, JSON.stringify(body)).lastInsertRowid);
  }

  /** A task is known by its day and place, such as 2.0 for the first one of the third day. */
  tick(id: number, task: string, on: boolean): void {
    const plan = this.get(id);
    const [day, at] = task.split('.').map(Number);
    if (!plan.days[day!]?.tasks[at!]) throw new Error('That task is not in the plan.');
    const done = plan.done.filter((t) => t !== task);
    this.#db.run('UPDATE company_plans SET done = ? WHERE id = ?', JSON.stringify(on ? [...done, task] : done), id);
  }

  reschedule(id: number, interviewOn: Day | null): void { this.get(id); this.#db.run('UPDATE company_plans SET interview_on = ? WHERE id = ?', interviewOn, id); }
  remove(id: number): void { this.#db.run('DELETE FROM company_plans WHERE id = ?', id); }
}

export const dayOfPlan = (plan: { startsOn: Day }, day: number) => addDays(plan.startsOn, day);
const read = (r: Row): CompanyPlan => ({ id: r.id, company: r.company, role: r.role, seniority: r.seniority, interviewOn: r.interview_on, startsOn: r.starts_on, posting: r.posting, done: JSON.parse(r.done) as string[], ...JSON.parse(r.body) as CompanyPlanBody });
