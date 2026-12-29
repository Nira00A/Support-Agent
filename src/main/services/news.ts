import { addDays, localDay, type Day } from '../../shared/dates.ts';
import type { Article, Edition } from '../../shared/types.ts';
import type { Clock } from './activity.ts';
import type { Db } from './database.ts';
import { articleId, type NewsItem } from './sources.ts';

const KEEP_BODY_DAYS = 30;
interface Row { id: string; day: Day; source: string; title: string; url: string; excerpt: string; summary: string; lessons: string; has_body: number; starred: number }
const COLUMNS = `a.id, a.day, a.source, a.title, a.url, a.excerpt, a.summary, a.lessons, LENGTH(a.body) > LENGTH(a.excerpt) + 40 AS has_body,
  EXISTS (SELECT 1 FROM stars WHERE kind = 'article' AND ref = a.id) AS starred`;
const toArticle = ({ has_body, starred, lessons, ...r }: Row): Article => ({ ...r, lessons: JSON.parse(lessons) as string[], hasBody: has_body === 1, starred: starred === 1 });

/** Every edition so far. Summaries stay for good; long texts go after 30 days unless starred or noted. */
export class News {
  readonly #db: Db;
  readonly #now: Clock;
  constructor(db: Db, now: Clock) { this.#db = db; this.#now = now; }

  days(): { day: Day; count: number }[] { return this.#db.all('SELECT day, COUNT(*) AS count FROM articles GROUP BY day ORDER BY day DESC'); }

  edition(day: Day): Edition | null {
    const row = this.#db.get<{ day: Day; fetched_at: string; summary: string; failed: string }>('SELECT * FROM editions WHERE day = ?', day);
    if (!row) return null;
    return { day, fetchedAt: row.fetched_at, summary: row.summary, failed: JSON.parse(row.failed) as string[], articles: this.#db.all<Row>(`SELECT ${COLUMNS} FROM articles a WHERE a.day = ? ORDER BY a.position`, day).map(toArticle) };
  }

  known(): Set<string> { return new Set(this.#db.all<{ id: string }>('SELECT id FROM articles').map((r) => r.id)); }

  /** Files what was found under today. A second update on the same day adds to it. */
  save(found: readonly { source: string; item: NewsItem }[], failed: readonly string[]): string[] {
    const day = localDay(this.#now());
    return this.#db.tx(() => {
      this.#db.run('INSERT INTO editions VALUES (?, ?, ?, ?) ON CONFLICT (day) DO UPDATE SET fetched_at = excluded.fetched_at, failed = excluded.failed', day, this.#now().toISOString(), '', JSON.stringify(failed));
      let position = this.#db.get<{ n: number }>('SELECT COUNT(*) AS n FROM articles WHERE day = ?', day)!.n;
      const added: string[] = [];
      for (const { source, item } of found) {
        const id = articleId(item.url);
        const result = this.#db.run('INSERT INTO articles (id, day, position, source, title, url, excerpt, body) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', id, day, position, source, item.title, item.url, item.excerpt, item.body);
        if (Number(result.changes)) { added.push(id); position++; }
      }
      return added;
    });
  }

  /** Items of a day that Claude has not summed up yet. */
  unsummed(day: Day): { id: string; source: string; title: string; text: string }[] {
    return this.#db.all("SELECT id, source, title, SUBSTR(CASE body WHEN '' THEN excerpt ELSE body END, 1, 1200) AS text FROM articles WHERE day = ? AND summary = '' ORDER BY position", day);
  }

  summarise(day: Day, summary: string, items: readonly { id: string; summary: string; lessons: readonly string[] }[]): void {
    this.#db.tx(() => {
      this.#db.run('UPDATE editions SET summary = ? WHERE day = ?', summary, day);
      for (const i of items) this.#db.run('UPDATE articles SET summary = ?, lessons = ? WHERE id = ?', i.summary, JSON.stringify(i.lessons), i.id);
    });
  }

  article(id: string): Article & { body: string } {
    const row = this.#db.get<Row & { body: string }>(`SELECT ${COLUMNS}, a.body FROM articles a WHERE a.id = ?`, id);
    if (!row) throw new Error('That item is no longer in the library.');
    const { body, ...rest } = row;
    return { ...toArticle(rest), body };
  }

  search(text: string): Article[] {
    const words = text.trim().split(/\s+/).filter(Boolean).slice(0, 8);
    if (words.length === 0) return [];
    const like = words.map((w) => `%${w.replace(/[\\%_]/g, '\\$&')}%`);
    const where = words.map(() => "(a.title || ' ' || a.summary || ' ' || a.excerpt || ' ' || a.source) LIKE ? ESCAPE '\\'").join(' AND ');
    return this.#db.all<Row>(`SELECT ${COLUMNS} FROM articles a WHERE ${where} ORDER BY a.day DESC, a.position LIMIT 100`, ...like).map(toArticle);
  }

  prune(noted: ReadonlySet<string>): void {
    const old = this.#db.all<{ id: string }>("SELECT id FROM articles WHERE day < ? AND body <> '' AND id NOT IN (SELECT ref FROM stars WHERE kind = 'article')", addDays(localDay(this.#now()), -KEEP_BODY_DAYS));
    this.#db.tx(() => { for (const { id } of old) if (!noted.has(id)) this.#db.run("UPDATE articles SET body = '' WHERE id = ?", id); });
  }
}
