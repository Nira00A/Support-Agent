import { addDays, daysBetween, localDay, type Day } from '../../shared/dates.ts';
import type { Hackathon, HackathonIdea, HackathonStep, Workflow } from '../../shared/types.ts';
import type { Activity, Clock } from './activity.ts';
import type { Db } from './database.ts';

const STEPS = ['Choose an idea', 'Collect the data', 'Build it', 'Record a demo', 'Submit'];
const REMINDERS = [7, 3, 1, 0];
/** What the owner starred or drew under. Such a hackathon stays for as long as they want it. */
const CHOSEN = "(id IN (SELECT ref FROM stars WHERE kind = 'hackathon') OR id IN (SELECT hackathon_id FROM hackathon_workflows))";

export type Listing = Pick<Hackathon, 'id' | 'site' | 'title' | 'url' | 'startsOn' | 'endsOn' | 'place' | 'online' | 'themes' | 'prize'>;
interface Row { id: string; site: string; title: string; url: string; starts_on: Day | null; ends_on: Day; place: string; online: number; themes: string; prize: string; own: number; joined: number; ideas: string }

export class Hackathons {
  readonly #db: Db;
  readonly #activity: Activity;
  readonly #now: Clock;
  constructor(db: Db, activity: Activity, now: Clock) { this.#db = db; this.#activity = activity; this.#now = now; }

  /** Open ones by deadline, and every one that is joined, starred or drawn under. */
  list(): Hackathon[] {
    const steps = this.#db.all<{ id: number; hackathon_id: string; text: string; done: number }>('SELECT id, hackathon_id, text, done FROM hackathon_steps ORDER BY hackathon_id, position');
    return this.#db.all<Row>(`SELECT * FROM hackathons WHERE joined = 1 OR ends_on >= ? OR ${CHOSEN} ORDER BY ends_on, title`, localDay(this.#now())).map((r) => ({
      id: r.id, site: r.site, title: r.title, url: r.url, startsOn: r.starts_on, endsOn: r.ends_on, place: r.place, online: r.online === 1, themes: JSON.parse(r.themes) as string[], prize: r.prize,
      own: r.own === 1, joined: r.joined === 1, ideas: JSON.parse(r.ideas) as HackathonIdea[],
      steps: steps.filter((s) => s.hackathon_id === r.id).map((s): HackathonStep => ({ id: s.id, text: s.text, done: s.done === 1 })),
    }));
  }

  get(id: string): Hackathon {
    const found = this.list().find((h) => h.id === id);
    if (!found) throw new Error('That hackathon is no longer listed.');
    return found;
  }

  /** Takes in what the sites list now. What the owner joined, wrote or ticked is never touched. Returns the new ones. */
  merge(listings: readonly Listing[], own = false): string[] {
    const today = localDay(this.#now());
    return this.#db.tx(() => {
      const known = new Set(this.#db.all<{ id: string }>('SELECT id FROM hackathons').map((r) => r.id));
      for (const l of listings) {
        this.#db.run(`INSERT INTO hackathons (id, site, title, url, starts_on, ends_on, place, online, themes, prize, own, seen_on) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT (id) DO UPDATE SET title = excluded.title, url = excluded.url, starts_on = COALESCE(excluded.starts_on, starts_on), ends_on = excluded.ends_on, place = excluded.place,
            online = excluded.online, themes = excluded.themes, prize = excluded.prize, seen_on = excluded.seen_on`,
          l.id, l.site, l.title, l.url, l.startsOn, l.endsOn, l.place, l.online ? 1 : 0, JSON.stringify(l.themes), l.prize, own ? 1 : 0, today);
      }
      // Ended ones go, and so do ones their site stopped listing a week ago.
      this.#db.run(`DELETE FROM hackathons WHERE joined = 0 AND NOT ${CHOSEN} AND (ends_on < ? OR (own = 0 AND seen_on < ?))`, today, addDays(today, -7));
      return listings.map((l) => l.id).filter((id) => !known.has(id));
    });
  }

  /** One the owner typed in or pasted. */
  add(input: { title: string; url: string; startsOn: Day | null; endsOn: Day; place: string; prize: string }): string {
    if (input.startsOn && input.endsOn < input.startsOn) throw new Error('It ends before it starts.');
    const host = input.url ? new URL(input.url).hostname.replace(/^www\./, '') : '';
    const site = ['devpost', 'unstop', 'devfolio', 'kaggle', 'mlh'].find((s) => host.includes(s));
    const id = `own/${crypto.randomUUID()}`;
    this.merge([{ id, site: site ? site[0]!.toUpperCase() + site.slice(1) : host || 'My own', title: input.title, url: input.url, startsOn: input.startsOn, endsOn: input.endsOn, place: input.place, online: !input.place, themes: [], prize: input.prize }], true);
    this.join(id, true);
    return id;
  }

  join(id: string, on: boolean): void {
    this.#db.tx(() => {
      const row = this.#db.get<{ own: number }>('SELECT own FROM hackathons WHERE id = ?', id);
      if (!row) throw new Error('That hackathon is no longer listed.');
      if (!on && row.own) {
        this.#db.run('DELETE FROM hackathons WHERE id = ?', id);
        this.#db.run('DELETE FROM hackathon_workflows WHERE hackathon_id = ?', id);
        this.#db.run("DELETE FROM stars WHERE kind = 'hackathon' AND ref = ?", id);
        return;
      }
      this.#db.run('UPDATE hackathons SET joined = ? WHERE id = ?', on ? 1 : 0, id);
      const count = this.#db.get<{ n: number }>('SELECT COUNT(*) AS n FROM hackathon_steps WHERE hackathon_id = ?', id)!.n;
      if (on && count === 0) this.setSteps(id, STEPS.map((text) => ({ text, done: false })));
    });
  }

  setSteps(id: string, steps: readonly { id?: number | undefined; text: string; done: boolean }[]): void {
    this.#db.tx(() => {
      const kept = steps.flatMap((s) => (s.id === undefined ? [] : [s.id]));
      for (const { id: old } of this.#db.all<{ id: number }>('SELECT id FROM hackathon_steps WHERE hackathon_id = ?', id)) if (!kept.includes(old)) this.#db.run('DELETE FROM hackathon_steps WHERE id = ?', old);
      steps.forEach((s, i) => {
        if (s.id === undefined) this.#db.run('INSERT INTO hackathon_steps (hackathon_id, text, done, position) VALUES (?, ?, ?, ?)', id, s.text, s.done ? 1 : 0, i);
        else this.#db.run('UPDATE hackathon_steps SET text = ?, position = ? WHERE id = ? AND hackathon_id = ?', s.text, i, s.id, id);
      });
    });
  }

  tick(step: number, done: boolean): void {
    this.#db.tx(() => {
      const row = this.#db.get<{ text: string; title: string }>('SELECT s.text, h.title FROM hackathon_steps s JOIN hackathons h ON h.id = s.hackathon_id WHERE s.id = ?', step);
      if (!row) throw new Error('That step no longer exists.');
      this.#db.run('UPDATE hackathon_steps SET done = ? WHERE id = ?', done ? 1 : 0, step);
      if (done) this.#activity.record('hackathon-step', String(step), `${row.title}: ${row.text}`);
    });
  }

  reschedule(id: string, startsOn: Day | null, endsOn: Day): void { this.#db.run('UPDATE hackathons SET starts_on = ?, ends_on = ? WHERE id = ? AND own = 1', startsOn, endsOn, id); }

  /** Adds to the ideas already there. Earlier ones are never replaced. */
  addIdeas(id: string, ideas: readonly HackathonIdea[]): void {
    this.#db.tx(() => {
      const row = this.#db.get<{ ideas: string }>('SELECT ideas FROM hackathons WHERE id = ?', id);
      if (row) this.#db.run('UPDATE hackathons SET ideas = ? WHERE id = ?', JSON.stringify([...JSON.parse(row.ideas) as HackathonIdea[], ...ideas]), id);
    });
  }

  workflow(id: string): Workflow {
    const row = this.#db.get<{ cards: string; lines: string }>('SELECT cards, lines FROM hackathon_workflows WHERE hackathon_id = ?', id);
    return row ? { cards: JSON.parse(row.cards) as Workflow['cards'], lines: JSON.parse(row.lines) as Workflow['lines'] } : { cards: [], lines: [] };
  }

  saveWorkflow(id: string, { cards, lines }: Workflow): void {
    if (cards.length === 0) { this.#db.run('DELETE FROM hackathon_workflows WHERE hackathon_id = ?', id); return; }
    if (!this.#db.get('SELECT 1 FROM hackathons WHERE id = ?', id)) return;
    const there = new Set(cards.map((c) => c.id));
    this.#db.run('INSERT INTO hackathon_workflows VALUES (?, ?, ?) ON CONFLICT (hackathon_id) DO UPDATE SET cards = excluded.cards, lines = excluded.lines', id, JSON.stringify(cards), JSON.stringify(lines.filter((l) => there.has(l.source) && there.has(l.target))));
  }

  /** Joined ones to mention today. */
  deadlines(day: Day): { id: string; title: string; daysLeft: number }[] {
    return this.list().filter((h) => h.joined).map((h) => ({ id: h.id, title: h.title, daysLeft: daysBetween(day, h.endsOn) })).filter((h) => REMINDERS.includes(h.daysLeft));
  }
}
