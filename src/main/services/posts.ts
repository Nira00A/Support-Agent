import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { localDay, type Day } from '../../shared/dates.ts';
import { MAX_SHOTS, type Post, type PostPicture } from '../../shared/career.ts';
import type { Activity, Clock } from './activity.ts';
import type { Db } from './database.ts';
import { writeFileAtomic } from './files.ts';

interface Row { id: number; day: Day; text: string; wishes: string; picture: string | null; shots: string; shared_on: Day | null }
const KINDS: [ext: string, type: string, starts: number[]][] = [['png', 'image/png', [0x89, 0x50, 0x4e, 0x47]], ['jpg', 'image/jpeg', [0xff, 0xd8, 0xff]], ['gif', 'image/gif', [0x47, 0x49, 0x46, 0x38]]];
const MOST_BYTES = 12 * 1024 * 1024;
/** Opens the box for a new post. LinkedIn does not document a way to fill it in, so the text is copied and pasted. */
export const SHARE_BOX = 'https://www.linkedin.com/feed/?shareActive=true';

/** What the owner shares about their learning. They always post it themselves. */
export class Posts {
  readonly #db: Db;
  readonly #activity: Activity;
  readonly #now: Clock;
  constructor(db: Db, activity: Activity, now: Clock) { this.#db = db; this.#activity = activity; this.#now = now; }

  list(): Post[] { return this.#db.all<Row>('SELECT * FROM posts ORDER BY id DESC').map(read); }
  get(id: number): Post { return read(this.#row(id)); }

  save(p: { id?: number | undefined; text: string; wishes: string; picture: PostPicture | null }): number {
    const picture = p.picture && JSON.stringify(p.picture);
    if (p.id === undefined) return Number(this.#db.run('INSERT INTO posts (day, text, wishes, picture) VALUES (?, ?, ?, ?)', localDay(this.#now()), p.text, p.wishes, picture).lastInsertRowid);
    this.#row(p.id);
    this.#db.run('UPDATE posts SET text = ?, wishes = ?, picture = ? WHERE id = ?', p.text, p.wishes, picture, p.id);
    return p.id;
  }

  dir(id: number): string { return join(this.#db.dir, 'posts', String(id)); }

  addShot(id: number, data: string): void {
    const { shots } = this.get(id);
    if (shots.length >= MAX_SHOTS) throw new Error(`A post holds up to ${MAX_SHOTS} screenshots.`);
    const { bytes, ext } = image(data);
    let n = 1;
    while (shots.some((s) => s.startsWith(`screenshot-${n}.`)) || KINDS.some(([e]) => existsSync(join(this.dir(id), `screenshot-${n}.${e}`)))) n++;
    const name = `screenshot-${n}.${ext}`;
    writeFileAtomic(join(this.dir(id), name), bytes);
    this.#shots(id, [...shots, name]);
  }

  removeShot(id: number, name: string): void {
    const { shots } = this.get(id);
    if (!shots.includes(name)) return;
    rmSync(join(this.dir(id), name), { force: true });
    this.#shots(id, shots.filter((s) => s !== name));
  }

  /** One screenshot as text that the interface can show. */
  shot(id: number, name: string): string {
    if (!this.get(id).shots.includes(name)) throw new Error('That screenshot was removed.');
    const type = KINDS.find(([ext]) => name.endsWith(`.${ext}`))![1];
    return `data:${type};base64,${readFileSync(join(this.dir(id), name)).toString('base64')}`;
  }

  /** Puts the drawn picture beside the screenshots, ready to be dragged into LinkedIn. */
  putPicture(id: number, data: string | null): string {
    this.#row(id);
    const file = join(this.dir(id), 'picture.png');
    mkdirSync(this.dir(id), { recursive: true });
    if (data) writeFileAtomic(file, image(data).bytes); else rmSync(file, { force: true });
    return this.dir(id);
  }

  shared(id: number, on: boolean): void {
    const row = this.#row(id);
    const today = localDay(this.#now());
    this.#db.tx(() => {
      this.#db.run('UPDATE posts SET shared_on = ? WHERE id = ?', on ? row.shared_on ?? today : null, id);
      if (on && !row.shared_on) this.#activity.record('post-shared', String(id), row.text.split('\n')[0]!.slice(0, 80) || 'A post');
      if (!on && row.shared_on) this.#activity.undo('post-shared', String(id), row.shared_on);
    });
  }

  remove(id: number): void { rmSync(this.dir(id), { recursive: true, force: true }); this.#db.run('DELETE FROM posts WHERE id = ?', id); }

  #shots(id: number, shots: string[]): void { this.#db.run('UPDATE posts SET shots = ? WHERE id = ?', JSON.stringify(shots), id); }
  #row(id: number): Row {
    const row = this.#db.get<Row>('SELECT * FROM posts WHERE id = ?', id);
    if (!row) throw new Error('That post was deleted.');
    return row;
  }
}

const read = (r: Row): Post => ({ id: r.id, day: r.day, text: r.text, wishes: r.wishes, picture: r.picture ? JSON.parse(r.picture) as PostPicture : null, shots: JSON.parse(r.shots) as string[], sharedOn: r.shared_on });

/** Checks what a picture is by how it begins, not by its name. */
export function image(data: string): { bytes: Buffer; ext: string } {
  const bytes = Buffer.from(data.slice(data.indexOf(',') + 1), 'base64');
  if (bytes.length > MOST_BYTES) throw new Error('That picture is larger than 12 MB.');
  const kind = KINDS.find(([, , starts]) => starts.every((b, i) => bytes[i] === b));
  if (!kind) throw new Error('Use a PNG, JPG or GIF picture.');
  return { bytes, ext: kind[0] };
}
