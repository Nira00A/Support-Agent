import { readFileSync, statSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { localDay } from '../../shared/dates.ts';
import { matchScore, type Resume, type ResumeMatch } from '../../shared/career.ts';
import type { Clock } from './activity.ts';
import type { Db } from './database.ts';

const MOST_BYTES = 10 * 1024 * 1024;
const SHORTEST = 100;
export const RESUME_TYPES = ['pdf', 'docx', 'md', 'txt'];
type MatchData = Pick<ResumeMatch, 'summary' | 'requirements' | 'rewrites'>;

/** The owner's resumes as text, and how each one fits the jobs it was held against. */
export class Resumes {
  readonly #db: Db;
  readonly #now: Clock;
  constructor(db: Db, now: Clock) { this.#db = db; this.#now = now; }

  list(): Resume[] {
    return this.#db.all('SELECT id, name, text, added_on AS addedOn, (SELECT COUNT(*) FROM applications a WHERE a.resume_id = resumes.id) AS applications FROM resumes ORDER BY id DESC');
  }

  get(id: number): Resume {
    const resume = this.list().find((r) => r.id === id);
    if (!resume) throw new Error('That resume was deleted.');
    return resume;
  }

  save(r: { id?: number | undefined; name: string; text: string }): number {
    if (r.id === undefined) return Number(this.#db.run('INSERT INTO resumes (name, text, added_on) VALUES (?, ?, ?)', r.name, r.text, localDay(this.#now())).lastInsertRowid);
    this.get(r.id);
    this.#db.run('UPDATE resumes SET name = ?, text = ? WHERE id = ?', r.name, r.text, r.id);
    return r.id;
  }

  remove(id: number): void { this.#db.run('DELETE FROM resumes WHERE id = ?', id); }

  matches(): ResumeMatch[] {
    return this.#db.all<{ id: number; resume_id: number; resume: string; title: string; day: string; data: string }>('SELECT m.id, m.resume_id, r.name AS resume, m.title, m.day, m.data FROM resume_matches m JOIN resumes r ON r.id = m.resume_id ORDER BY m.id DESC')
      .map((m) => { const data = JSON.parse(m.data) as MatchData; return { id: m.id, resumeId: m.resume_id, resume: m.resume, title: m.title, day: m.day, score: matchScore(data.requirements), ...data }; });
  }

  saveMatch(resumeId: number, title: string, data: MatchData): number {
    return Number(this.#db.run('INSERT INTO resume_matches (resume_id, title, day, data) VALUES (?, ?, ?, ?)', resumeId, title, localDay(this.#now()), JSON.stringify(data)).lastInsertRowid);
  }

  removeMatch(id: number): void { this.#db.run('DELETE FROM resume_matches WHERE id = ?', id); }
}

/** The words of a resume file. */
export async function readResume(file: string): Promise<{ name: string; text: string }> {
  if (statSync(file).size > MOST_BYTES) throw new Error('That file is larger than 10 MB.');
  const type = extname(file).toLowerCase();
  const bytes = readFileSync(file);
  let text: string;
  if (type === '.pdf') text = await fromPdf(bytes);
  else if (type === '.docx') text = fromWord(bytes);
  else if (type === '.md' || type === '.txt') text = bytes.toString('utf8');
  else throw new Error('Use a PDF, Word (.docx) or text file.');
  text = text.replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (text.length < SHORTEST) throw new Error('There is almost no text in that file. A scanned resume holds only a picture: paste its text instead.');
  return { name: basename(file, extname(file)), text };
}

async function fromPdf(bytes: Buffer): Promise<string> {
  const { extractText } = await import('unpdf');
  try { return (await extractText(new Uint8Array(bytes))).text.join('\n\n'); } catch { throw new Error('That PDF could not be read. Save it again without a password, or paste its text.'); }
}

/** A Word file is a ZIP archive with the text in one XML file. */
export function fromWord(zip: Buffer): string {
  const unreadable = () => new Error('That Word file could not be read. Save it again as .docx, or paste its text.');
  try {
    const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
    if (end < 0) throw unreadable();
    let at = zip.readUInt32LE(end + 16);
    for (let left = zip.readUInt16LE(end + 10); left > 0; left--) {
      const [method, size, nameLength, extra, comment, start] = [zip.readUInt16LE(at + 10), zip.readUInt32LE(at + 20), zip.readUInt16LE(at + 28), zip.readUInt16LE(at + 30), zip.readUInt16LE(at + 32), zip.readUInt32LE(at + 42)];
      if (zip.toString('utf8', at + 46, at + 46 + nameLength) === 'word/document.xml') {
        const from = start + 30 + zip.readUInt16LE(start + 26) + zip.readUInt16LE(start + 28);
        const data = zip.subarray(from, from + size);
        const xml = (method === 0 ? data : inflateRawSync(data, { maxOutputLength: MOST_BYTES * 4 })).toString('utf8');
        return xml.replace(/<w:tab\b[^>]*>/g, ' ').replace(/<w:br\b[^>]*>|<\/w:p>/g, '\n').replace(/<[^>]+>/g, '')
          .replace(/&(lt|gt|quot|apos|amp);/g, (_, e: string) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[e]!);
      }
      at += 46 + nameLength + extra + comment;
    }
  } catch { throw unreadable(); }
  throw unreadable();
}
