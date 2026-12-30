import type { Sheet } from '../../shared/career.ts';
import type { ContentStore } from './content.ts';
import type { Db } from './database.ts';

/** One page for each lesson: from the lesson itself at first, and sharper once an agent has written it. */
export class Sheets {
  readonly #db: Db;
  readonly #content: ContentStore;
  readonly #made = new Map<string, Sheet>();
  constructor(db: Db, content: ContentStore) { this.#db = db; this.#content = content; }

  get(lesson: string): Sheet { return this.many([lesson])[0]!; }

  many(lessons: readonly string[]): Sheet[] {
    const written = new Map(this.#db.all<{ lesson_id: string; data: string }>('SELECT lesson_id, data FROM sheets').map((r) => [r.lesson_id, r.data]));
    return lessons.map((id) => { const data = written.get(id); return data ? JSON.parse(data) as Sheet : this.#fromLesson(id); });
  }

  save(sheet: Sheet): void { this.#db.run('INSERT INTO sheets VALUES (?, ?) ON CONFLICT (lesson_id) DO UPDATE SET data = excluded.data', sheet.lesson, JSON.stringify(sheet)); }

  /** Back to the one made from the lesson. */
  reset(lesson: string): void { this.#db.run('DELETE FROM sheets WHERE lesson_id = ?', lesson); }

  #fromLesson(id: string): Sheet {
    const kept = this.#made.get(id);
    if (kept) return kept;
    const lesson = this.#content.lesson(id);
    const body = this.#content.lessonBody(id);
    const recall = this.#content.sectionQuestions(id).flatMap((q) => {
      const question = this.#content.findQuestion(q);
      const short = question && this.#content.question(q).answer.find((p) => p.title === 'Short answer')?.body;
      return question && short ? [{ question: question.title, answer: short.trim() }] : [];
    });
    const sheet: Sheet = {
      lesson: id, title: lesson.title, by: 'lesson', idea: lesson.summary, points: bullets(section(body, /Learning Objectives|Objectives/)).slice(0, 6), terms: terms(section(body, /Key Terms|Key terms|Glossary/)).slice(0, 10),
      traps: bullets(section(body, /(?:Common )?Pitfalls|Production Failure Modes|Common Mistakes/)).slice(0, 5), example: '', recall,
    };
    this.#made.set(id, sheet);
    return sheet;
  }
}

/** The text under a heading, up to the next one of the same size. */
function section(body: string, heading: RegExp): string {
  const start = body.search(new RegExp(`^## (?:${heading.source})\\s*$`, 'm'));
  if (start < 0) return '';
  const rest = body.slice(body.indexOf('\n', start) + 1);
  const end = rest.search(/^## /m);
  return end < 0 ? rest : rest.slice(0, end);
}

const plain = (text: string) => text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();
const bullets = (text: string) => [...text.matchAll(/^(?:[-*]|\d+\.) (.+(?:\n {2,}\S.*)*)/gm)].map((m) => plain(m[1]!));

/** Most lessons hold their terms in a table whose last column says what each one really means. */
function terms(text: string): Sheet['terms'] {
  const rows = text.split('\n').filter((l) => l.trim().startsWith('|')).map((l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => plain(c.replaceAll('\\|', '|'))));
  if (rows.length > 2) return rows.slice(2).filter((r) => r.length >= 2 && r[0]).map((r) => ({ term: r[0]!.replaceAll('**', ''), meaning: r.at(-1)! }));
  return bullets(text).flatMap((b) => { const m = b.match(/^\*\*(.+?)\*\*[:.]?\s*[-:–]?\s*(.+)$/); return m ? [{ term: m[1]!.replace(/[:.]$/, ''), meaning: m[2]! }] : []; });
}
