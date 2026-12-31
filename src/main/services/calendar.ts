import { addDays, daysBetween, localDay, type Day } from '../../shared/dates.ts';
import { isBehind } from '../../shared/scoring.ts';
import type { CalendarItem, OwnEvent } from '../../shared/types.ts';
import type { Applications } from './applications.ts';
import type { Clock } from './activity.ts';
import type { Companies } from './companies.ts';
import type { Courses } from './courses.ts';
import type { Db } from './database.ts';
import type { Hackathons } from './hackathons.ts';
import type { Learning } from './learning.ts';
import { lessonShare } from './planner.ts';
import type { SettingsStore } from './settings.ts';
import type { TakeHomes } from './take-homes.ts';

interface Parts { db: Db; settings: SettingsStore; learning: Learning; applications: Applications; courses: Courses; hackathons: Hackathons; companies: Companies; takeHomes: TakeHomes; now: Clock }

/** Gathers everything with dates into bars. Only the owner's own events are stored here. */
export class Calendar {
  readonly #p: Parts;
  constructor(parts: Parts) { this.#p = parts; }

  items(from: Day, to: Day): CalendarItem[] {
    const { settings, applications, courses, hackathons, companies, takeHomes } = this.#p;
    const interviewOn = settings.get().interviewOn;
    const all: CalendarItem[] = [
      ...(interviewOn ? [{ id: 'interview:main', kind: 'interview' as const, title: 'Interview', start: interviewOn, end: interviewOn, progress: null, color: 'orange', route: 'settings', movable: true }] : []),
      ...applications.list().filter((a) => a.nextStepOn && !['rejected', 'withdrawn'].includes(a.status)).map((a): CalendarItem => ({
        id: `step:${a.id}`, kind: 'step', title: `${a.company}: ${a.nextStep || 'next step'}`, start: a.nextStepOn!, end: a.nextStepOn!, progress: null, color: 'orange', route: `jobs/${a.id}`, movable: true,
      })),
      ...companies.list().filter((p) => p.interviewOn).map((p): CalendarItem => {
        const tasks = p.days.reduce((n, d) => n + d.tasks.length, 0);
        return { id: `company:${p.id}`, kind: 'company', title: `Interview at ${p.company}`, start: p.startsOn <= p.interviewOn! ? p.startsOn : p.interviewOn!, end: p.interviewOn!, progress: tasks ? p.done.length / tasks : 0, color: 'orange', route: `companies/${p.id}`, movable: false };
      }),
      ...takeHomes.list().filter((t) => t.status === 'running').map((t): CalendarItem => ({
        id: `take-home:${t.id}`, kind: 'take-home', title: t.title, start: localDay(new Date(t.startedAt)), end: localDay(new Date(t.endsAt)), progress: null, color: 'violet', route: `take-homes/${t.id}`, movable: false,
      })),
      ...hackathons.list().filter((h) => h.joined).map((h): CalendarItem => ({
        id: `hackathon:${h.id}`, kind: 'hackathon', title: h.title, start: h.startsOn && h.startsOn <= h.endsOn ? h.startsOn : h.endsOn, end: h.endsOn,
        progress: h.steps.length ? h.steps.filter((s) => s.done).length / h.steps.length : 0, color: h.site === 'Kaggle' ? 'violet' : 'blue', route: `hackathons/${h.id}`, movable: h.own,
      })),
      ...courses.list().filter((c) => c.startsOn && c.endsOn).map((c): CalendarItem => ({
        id: `course:${c.id}`, kind: 'course', title: c.title, start: c.startsOn!, end: c.endsOn!, progress: c.videos.length ? c.videos.filter((v) => v.watched).length / c.videos.length : 0, color: 'red', route: `courses/${c.id}`, movable: true,
      })),
      ...this.#stages(),
      ...this.events().map((e): CalendarItem => ({ id: `event:${e.id}`, kind: 'event', title: e.title, start: e.startsOn, end: e.endsOn, progress: e.progress / 100, color: e.color, route: '', movable: true })),
    ];
    return all.filter((i) => i.start <= to && i.end >= from).sort((a, b) => a.start.localeCompare(b.start) || b.end.localeCompare(a.end));
  }

  events(): OwnEvent[] { return this.#p.db.all<OwnEvent>('SELECT id, title, starts_on AS startsOn, ends_on AS endsOn, progress, color, details FROM calendar_events ORDER BY starts_on, id'); }

  save(e: Omit<OwnEvent, 'id'> & { id?: number | undefined }): number {
    if (e.endsOn < e.startsOn) throw new Error('The event ends before it starts.');
    const values = [e.title, e.startsOn, e.endsOn, e.progress, e.color, e.details];
    if (e.id === undefined) return Number(this.#p.db.run('INSERT INTO calendar_events (title, starts_on, ends_on, progress, color, details) VALUES (?, ?, ?, ?, ?, ?)', ...values).lastInsertRowid);
    this.#p.db.run('UPDATE calendar_events SET title = ?, starts_on = ?, ends_on = ?, progress = ?, color = ?, details = ? WHERE id = ?', ...values, e.id);
    return e.id;
  }

  remove(id: number): void { this.#p.db.run('DELETE FROM calendar_events WHERE id = ?', id); }

  /** Moves a whole bar so that it starts on another day. */
  move(key: string, start: Day): void {
    const [kind = '', id = ''] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
    const shift = (from: Day, to: Day) => addDays(start, daysBetween(from, to));
    const { settings, applications, courses, hackathons } = this.#p;
    if (kind === 'event') {
      const e = this.events().find((x) => x.id === Number(id));
      if (e) this.save({ ...e, startsOn: start, endsOn: shift(e.startsOn, e.endsOn) });
    } else if (kind === 'interview') settings.update({ interviewOn: start });
    else if (kind === 'step') {
      const a = applications.list().find((x) => x.id === Number(id));
      if (a) applications.save({ ...a, nextStepOn: start });
    } else if (kind === 'course') {
      const c = courses.get(Number(id));
      if (c.startsOn && c.endsOn) courses.schedule(c.id, start, shift(c.startsOn, c.endsOn));
    } else if (kind === 'hackathon' && hackathons.get(id).own) {
      const h = hackathons.get(id);
      hackathons.reschedule(id, h.startsOn && start, h.startsOn ? shift(h.startsOn, h.endsOn) : start);
    } else throw new Error('This one cannot be moved, because its dates are set elsewhere.');
  }

  /** Where each roadmap stage falls: finished ones when they were done, the rest at the current pace. */
  #stages(): CalendarItem[] {
    const today = localDay(this.#p.now());
    const settings = this.#p.settings.get();
    const perDay = Math.max(1, settings.minutesPerDay * lessonShare(settings.leetcodeInPlan));
    const times = new Map(this.#p.db.all<{ id: string; read_at: string | null; completed_at: string | null }>('SELECT id, read_at, completed_at FROM lessons').map((r) => [r.id, r]));
    const dayOf = (at: string | null | undefined) => (at ? localDay(new Date(at)) : null);
    let ahead = 0;
    return this.#p.learning.map(settings).flatMap((stage, n): CalendarItem[] => {
      const finished = stage.levels.filter(isBehind);
      const days = stage.levels.flatMap((l) => [dayOf(times.get(l.lesson.id)?.read_at), dayOf(times.get(l.lesson.id)?.completed_at)]).filter((d) => d !== null).sort();
      const left = stage.levels.filter((l) => !finished.includes(l)).reduce((sum, l) => sum + l.lesson.minutes, 0);
      if (left === 0 && days.length === 0) return [];
      const planned = addDays(today, Math.floor(ahead / perDay));
      ahead += left;
      const end = left === 0 ? days.at(-1)! : addDays(today, Math.max(0, Math.ceil(ahead / perDay) - 1));
      const start = days[0] && days[0] < planned ? days[0] : planned;
      return [{ id: `stage:${n}`, kind: 'stage', title: stage.title, start: start < end ? start : end, end, progress: finished.length / stage.levels.length, color: 'green', route: 'roadmap', movable: false }];
    });
  }
}
