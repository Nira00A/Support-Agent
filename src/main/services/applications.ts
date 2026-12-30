import type { ApplicationStats, ReplyRow } from '../../shared/career.ts';
import { addDays, daysBetween, localDay, weekday, type Day } from '../../shared/dates.ts';
import {
  APPLICATION_STATUSES, type Application, type ApplicationInput, type ApplicationStatus, type ImportResult, type Platform, type TodayView,
} from '../../shared/types.ts';
import type { Activity, Clock } from './activity.ts';
import { formatCsv, parseCsv, unescapeCell } from './csv.ts';
import type { Db } from './database.ts';

const QUIET_DAYS = 10;
const WORTH_CHASING_DAYS = 45;
const QUIET_SHOWN = 5;
const SENT: ReadonlySet<ApplicationStatus> = new Set(['applied', 'assessment', 'interview', 'offer', 'rejected', 'withdrawn']);

const COLUMNS = `id, platform_id AS platformId, company, role, status, applied_on AS appliedOn, location, link, contact,
  next_step AS nextStep, next_step_on AS nextStepOn, notes, resume_id AS resumeId, updated_on AS updatedOn`;

const EXPORT_HEADER = ['Site', 'Company', 'Role', 'Status', 'Applied on', 'Next step', 'Next step on', 'Location', 'Link', 'Contact', 'Notes'];

type Field = 'site' | 'company' | 'role' | 'status' | 'appliedOn' | 'nextStep' | 'nextStepOn' | 'location' | 'link' | 'contact' | 'notes';
const HEADERS: Record<Field, string[]> = {
  site: ['site', 'platform', 'source'],
  company: ['company name', 'company', 'employer', 'organisation', 'organization'],
  role: ['job title', 'role', 'title', 'position', 'designation'],
  status: ['status', 'stage'],
  appliedOn: ['application date', 'applied on', 'applied date', 'date applied', 'date'],
  nextStep: ['next step', 'next action'],
  nextStepOn: ['next step on', 'next step date'],
  location: ['location', 'city'],
  link: ['job url', 'link', 'url', 'job link'],
  contact: ['contact', 'recruiter'],
  notes: ['notes', 'comments'],
};

export class Applications {
  readonly #db: Db;
  readonly #activity: Activity;
  readonly #now: Clock;
  constructor(db: Db, activity: Activity, now: Clock) { this.#db = db; this.#activity = activity; this.#now = now; }

  // ---------- Sites ----------

  platforms(): Platform[] {
    return this.#db.all<Platform>(`SELECT p.id, p.name, p.domain, p.home, p.search, COUNT(a.id) AS count
      FROM platforms p LEFT JOIN applications a ON a.platform_id = p.id GROUP BY p.id ORDER BY p.id`);
  }

  savePlatform(input: { id?: number | undefined; name: string; home: string; search: string }): void {
    const home = input.home.trim();
    const search = input.search.trim();
    for (const url of [home, search]) if (url && !isHttps(url)) throw new Error('Site addresses must start with https://');
    const domain = home ? new URL(home).hostname.replace(/^(www|in|m)\./, '') : '';
    const name = input.name.trim();
    if (!name) throw new Error('Give the site a name.');
    const clash = this.#db.get<{ id: number }>('SELECT id FROM platforms WHERE name = ?', name);
    if (clash && clash.id !== input.id) throw new Error(`${name} is already in your list.`);
    if (input.id) this.#db.run('UPDATE platforms SET name = ?, domain = ?, home = ?, search = ? WHERE id = ?', name, domain, home, search, input.id);
    else this.#db.run('INSERT INTO platforms (name, domain, home, search) VALUES (?, ?, ?, ?)', name, domain, home, search);
  }

  removePlatform(id: number): void {
    const count = this.#db.get<{ n: number }>('SELECT COUNT(*) AS n FROM applications WHERE platform_id = ?', id)!.n;
    if (count > 0) throw new Error(`This site still has ${count} application${count === 1 ? '' : 's'}. Move or delete them first.`);
    this.#db.run('DELETE FROM platforms WHERE id = ?', id);
  }

  detectPlatform(link: string): number | null {
    if (!isWeb(link)) return null;
    const host = new URL(link).hostname.toLowerCase();
    return this.platforms().find((p) => p.domain && (host === p.domain || host.endsWith(`.${p.domain}`)))?.id ?? null;
  }

  /** The same search on each chosen site, or its home page when its search address is unknown. */
  searchLinks(role: string, city: string, ids: readonly number[]): { name: string; url: string }[] {
    const fill = (template: string) => (city.trim() ? template : template.replace(/-in-\{city-slug\}/, ''))
      .replaceAll('{role}', encodeURIComponent(role.trim())).replaceAll('{city}', encodeURIComponent(city.trim()))
      .replaceAll('{role-slug}', slug(role)).replaceAll('{city-slug}', slug(city));
    return this.platforms().filter((p) => ids.includes(p.id))
      .map((p) => ({ name: p.name, url: p.search && role.trim() ? fill(p.search) : p.home })).filter((l) => isHttps(l.url));
  }

  // ---------- Applications ----------

  list(): Application[] {
    return this.#db.all<Application>(`SELECT ${COLUMNS} FROM applications ORDER BY COALESCE(applied_on, updated_on) DESC, id DESC`);
  }

  save(input: ApplicationInput): number {
    const today = localDay(this.#now());
    const company = input.company.trim();
    if (!company) throw new Error('Enter the company name.');
    const link = input.link.trim();
    if (link && !isWeb(link)) throw new Error('The link must be a web address starting with https:// or http://');
    const appliedOn = input.appliedOn ?? (SENT.has(input.status) ? today : null);
    const values = [
      input.platformId, company, input.role.trim(), input.status, appliedOn, input.location.trim(), link, input.contact.trim(),
      input.nextStep.trim(), input.nextStepOn, input.notes.trim(), today,
    ];
    return this.#db.tx(() => {
      let id = input.id;
      const before = id ? this.#db.get<{ resume_id: number | null; reached: string; replied_on: Day | null }>('SELECT resume_id, reached, replied_on FROM applications WHERE id = ?', id) : undefined;
      const past = pastOf(input.status, before, today);
      const resume = input.resumeId === undefined ? before?.resume_id ?? null : input.resumeId;
      if (id) {
        const result = this.#db.run(`UPDATE applications SET platform_id = ?, company = ?, role = ?, status = ?, applied_on = ?, location = ?, link = ?,
          contact = ?, next_step = ?, next_step_on = ?, notes = ?, updated_on = ?, resume_id = ?, reached = ?, replied_on = ? WHERE id = ?`, ...values, resume, past.reached, past.repliedOn, id);
        if (Number(result.changes) === 0) throw new Error('That application no longer exists.');
      } else {
        id = Number(this.#db.run(`INSERT INTO applications (platform_id, company, role, status, applied_on, location, link, contact,
          next_step, next_step_on, notes, updated_on, resume_id, reached, replied_on) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, ...values, resume, past.reached, past.repliedOn).lastInsertRowid);
      }
      this.#recordSent(id, input.status, company, input.role, appliedOn);
      return id;
    });
  }

  remove(id: number): void { this.#db.run('DELETE FROM applications WHERE id = ?', id); }

  /** Planned steps that are due, then a few recent applications that have gone quiet. */
  dueSteps(day: Day): TodayView['nextSteps'] {
    const open = this.list().filter((a) => !['offer', 'rejected', 'withdrawn'].includes(a.status));
    const planned = open.filter((a) => a.nextStep && a.nextStepOn && a.nextStepOn <= day)
      .map((a) => ({ id: a.id, company: a.company, text: a.nextStep, day: a.nextStepOn!, overdue: a.nextStepOn! < day }))
      .sort((a, b) => a.day.localeCompare(b.day));
    const quiet = open.filter((a) => a.status !== 'saved' && !a.nextStep && a.appliedOn && a.appliedOn >= addDays(day, -WORTH_CHASING_DAYS))
      .map((a) => ({ a, due: addDays(a.updatedOn > a.appliedOn! ? a.updatedOn : a.appliedOn!, QUIET_DAYS) }))
      .filter(({ due }) => due <= day)
      .slice(0, QUIET_SHOWN)
      .map(({ a, due }) => ({ id: a.id, company: a.company, text: 'No news for 10 days. Send a follow-up.', day: due, overdue: false }));
    return [...planned, ...quiet];
  }

  // ---------- Statistics ----------

  /** What was sent and what came back. A reply means that they moved the application on. */
  stats(): ApplicationStats {
    const rows = this.#db.all<{ platform_id: number; resume_id: number | null; status: ApplicationStatus; reached: string; applied_on: Day | null; replied_on: Day | null }>('SELECT platform_id, resume_id, status, reached, applied_on, replied_on FROM applications WHERE reached <> \'\'');
    const count = (list: typeof rows) => ({
      sent: list.length, replied: list.filter((r) => r.reached !== 'applied').length,
      interviews: list.filter((r) => r.reached === 'interview' || r.reached === 'offer').length, offers: list.filter((r) => r.reached === 'offer').length,
    });
    const group = (names: { id: number; name: string }[], of: (r: (typeof rows)[number]) => number | null): ReplyRow[] => names
      .map((n) => ({ ...n, ...count(rows.filter((r) => of(r) === n.id)) })).filter((n) => n.sent > 0)
      .sort((a, b) => b.replied / b.sent - a.replied / a.sent || b.sent - a.sent);
    const waits = rows.flatMap((r) => (r.reached !== 'applied' && r.applied_on && r.replied_on && r.replied_on >= r.applied_on ? [daysBetween(r.applied_on, r.replied_on)] : [])).sort((a, b) => a - b);
    const today = localDay(this.#now());
    const thisWeek = addDays(today, -((weekday(today) + 6) % 7));
    return {
      ...count(rows), rejected: rows.filter((r) => r.status === 'rejected').length, waiting: rows.filter((r) => r.status === 'applied').length,
      daysToReply: waits.length ? waits[Math.floor((waits.length - 1) / 2)]! : null,
      sites: group(this.platforms(), (r) => r.platform_id), resumes: group(this.#db.all('SELECT id, name FROM resumes ORDER BY id'), (r) => r.resume_id),
      weeks: Array.from({ length: 12 }, (_, i) => { const start = addDays(thisWeek, (i - 11) * 7); return { start, sent: rows.filter((r) => r.applied_on && r.applied_on >= start && r.applied_on < addDays(start, 7)).length }; }),
    };
  }

  // ---------- CSV ----------

  exportCsv(): string {
    const names = new Map(this.platforms().map((p) => [p.id, p.name]));
    return formatCsv([EXPORT_HEADER, ...this.list().map((a) => [
      names.get(a.platformId) ?? '', a.company, a.role, a.status, a.appliedOn ?? '', a.nextStep, a.nextStepOn ?? '', a.location, a.link, a.contact, a.notes,
    ])]);
  }

  importCsv(text: string, platformId: number): ImportResult {
    const [header, ...rows] = parseCsv(text);
    const names = (header?.cells ?? []).map((c) => c.trim().toLowerCase());
    const column = Object.fromEntries((Object.keys(HEADERS) as Field[]).map((f) => [f, HEADERS[f].map((h) => names.indexOf(h)).find((i) => i >= 0) ?? -1])) as Record<Field, number>;
    if (column.company < 0) throw new Error('This file has no "Company" column. Export "Job Applications" from LinkedIn, or add a header row.');
    const cell = (cells: string[], field: Field) => unescapeCell(cells[column[field]] ?? '').trim();
    const linkedIn = names.includes('application date');
    const readDate = dateReader(rows.flatMap((r) => [cell(r.cells, 'appliedOn'), cell(r.cells, 'nextStepOn')]), linkedIn);

    const existing = this.list();
    const sites = new Map(this.platforms().map((p) => [p.name.toLowerCase(), p.id]));
    const result: ImportResult = { added: 0, skipped: 0, failed: [] };
    this.#db.tx(() => {
      for (const { line, cells } of rows) {
        const company = cell(cells, 'company');
        if (!company) { result.failed.push({ line, reason: 'No company name' }); continue; }
        const link = cell(cells, 'link');
        const role = cell(cells, 'role');
        const site = sites.get(cell(cells, 'site').toLowerCase()) ?? this.detectPlatform(link) ?? platformId;
        const candidate = { company, role, link, platformId: site };
        if (existing.some((a) => isSame(a, candidate))) { result.skipped++; continue; }
        const rawDate = cell(cells, 'appliedOn');
        const appliedOn = readDate(rawDate);
        if (rawDate && !appliedOn) { result.failed.push({ line, reason: `Date not understood: ${rawDate}` }); continue; }
        const status = APPLICATION_STATUSES.find((s) => s === cell(cells, 'status').toLowerCase()) ?? 'applied';
        const input: ApplicationInput = {
          ...candidate, link: isWeb(link) ? link : '', status, appliedOn, location: cell(cells, 'location'), contact: cell(cells, 'contact'),
          nextStep: cell(cells, 'nextStep'), nextStepOn: readDate(cell(cells, 'nextStepOn')), notes: cell(cells, 'notes'),
        };
        const id = this.save(input);
        existing.push({ ...input, id, updatedOn: '' } as Application);
        result.added++;
      }
    });
    return result;
  }

  #recordSent(id: number, status: ApplicationStatus, company: string, role: string, appliedOn: Day | null) {
    if (!SENT.has(status) || !appliedOn || appliedOn > localDay(this.#now())) return;
    const ref = `application-${id}`;
    if (this.#db.get('SELECT 1 FROM events WHERE kind = ? AND ref = ?', 'application-sent', ref)) return;
    this.#activity.record('application-sent', ref, role ? `${company}, ${role}` : company, appliedOn);
  }
}

/** How far an application came, which a rejection does not take back, and when they first answered. */
function pastOf(status: ApplicationStatus, before: { reached: string; replied_on: Day | null } | undefined, today: Day): { reached: string; repliedOn: Day | null } {
  if (status === 'saved') return { reached: '', repliedOn: null };
  if (status === 'applied') return { reached: status, repliedOn: null };
  if (status === 'withdrawn') return { reached: before?.reached || 'applied', repliedOn: before?.replied_on ?? null };
  // One that is added with an answer already in it was answered on a day nobody wrote down.
  return { reached: status === 'rejected' ? before?.reached || 'applied' : status, repliedOn: before ? before.replied_on ?? today : null };
}

const slug = (text: string) => text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function parseUrl(text: string): URL | null {
  try { return new URL(text); } catch { return null; }
}
const isHttps = (text: string) => parseUrl(text)?.protocol === 'https:';
const isWeb = (text: string) => ['https:', 'http:'].includes(parseUrl(text)?.protocol ?? '');

function isSame(a: { company: string; role: string; link: string; platformId: number }, b: typeof a): boolean {
  const key = (link: string) => { const url = parseUrl(link); return url ? `${url.hostname}${url.pathname.replace(/\/$/, '')}${url.hostname.includes('linkedin.') ? '' : url.search}`.toLowerCase() : ''; };
  if (key(a.link) && key(b.link)) return key(a.link) === key(b.link);
  const text = (x: typeof a) => `${x.company}|${x.role}`.toLowerCase().replace(/\s+/g, ' ');
  return a.platformId === b.platformId && text(a) === text(b);
}

/** Decides once per file whether 03/04/2026 means 3 April or 4 March. LinkedIn exports put the month first. */
function dateReader(values: readonly string[], monthFirst: boolean): (value: string) => Day | null {
  const numeric = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/;
  const parts = values.map((v) => v.match(numeric)).filter((m) => m !== null);
  const swap = parts.some((m) => Number(m[1]) > 12) ? false : parts.some((m) => Number(m[2]) > 12) ? true : monthFirst;
  return (value) => {
    if (!value) return null;
    const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
    const m = value.match(numeric);
    if (iso) return validDay(Number(iso[1]), Number(iso[2]), Number(iso[3]));
    if (m) {
      const year = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]);
      return swap ? validDay(year, Number(m[1]), Number(m[2])) : validDay(year, Number(m[2]), Number(m[1]));
    }
    const parsed = /[a-z]{3}/i.test(value) ? new Date(value) : new Date(NaN);
    return Number.isNaN(parsed.getTime()) ? null : localDay(parsed);
  };
}

function validDay(year: number, month: number, day: number): Day | null {
  const date = new Date(year, month - 1, day);
  return date.getMonth() === month - 1 && date.getDate() === day ? localDay(date) : null;
}
