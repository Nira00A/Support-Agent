import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { formatDay } from '../../shared/dates.ts';
import type { ItemKey, Note, NoteGraph, NoteSaved, NoteSummary } from '../../shared/types.ts';
import type { Activity, Clock } from './activity.ts';
import { writeFileAtomic } from './files.ts';

const LOG = 'log:';
const LINK = /\[\[([^\][|#\n]+)((?:#[^\][|\n]*)?(?:\|[^\][\n]*)?)\]\]/g;
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

interface Entry { id: string; title: string; item: ItemKey; body: string; lower: string; tags: string[]; links: string[]; stamp: string; updatedAt: string }

/** Plain Markdown files that Obsidian can open too. Files are read once, and again only when they change. */
export class Notes {
  readonly #dir: string;
  readonly #logs: string;
  readonly #activity: Activity;
  readonly #now: Clock;
  #entries = new Map<string, Entry>();

  constructor(dataDir: string, activity: Activity, now: Clock) {
    this.#dir = join(dataDir, 'notes');
    this.#logs = join(dataDir, 'daily');
    this.#activity = activity;
    this.#now = now;
  }

  list(): NoteSummary[] {
    return [...this.#scan().values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((e) => summary(e));
  }

  get(id: string): Note {
    const file = this.file(id);
    if (!existsSync(file)) throw new Error('That note no longer exists.');
    const text = read(file);
    const { header, body } = split(text);
    const title = titleOf(id);
    const backlinks = [...this.#scan().values()].filter((e) => e.id !== id && e.links.some((l) => same(l, id))).map((e) => ({ id: e.id, title: e.title }));
    return { id, title, item: itemOf(header), body, version: versionOf(text), backlinks };
  }

  forItem(item: ItemKey): Note | null {
    const found = [...this.#scan().values()].find((e) => e.item === item);
    return found ? this.get(found.id) : null;
  }

  create(title: string, item: ItemKey = '', body = ''): NoteSaved {
    const id = this.#freeName(safeName(title));
    const text = (item ? `---\ncobalt: ${item}\n---\n` : '') + body;
    writeFileAtomic(this.file(id), text);
    this.#credit(id, body);
    return { id, version: versionOf(text), conflict: null };
  }

  /** `version` is what the editor last read. If the file is different by now, both texts are kept. */
  save(id: string, body: string, version: string): NoteSaved {
    const file = this.file(id);
    const current = existsSync(file) ? read(file) : null;
    let conflict: string | null = null;
    if (current !== null && versionOf(current) !== version && split(current).body !== body) {
      const at = this.#now();
      const time = `${String(at.getHours()).padStart(2, '0')}.${String(at.getMinutes()).padStart(2, '0')}`;
      conflict = this.#freeName(safeName(`${titleOf(id)} (other version ${time})`));
      writeFileAtomic(this.file(conflict), split(current).body);
    }
    const header = current === null ? (this.#entries.get(id)?.item ? `---\ncobalt: ${this.#entries.get(id)!.item}\n---\n` : '') : split(current).header;
    const text = header + body;
    writeFileAtomic(file, text);
    this.#credit(id, body);
    return { id, version: versionOf(text), conflict };
  }

  rename(id: string, title: string): string {
    if (id.startsWith(LOG)) throw new Error('Daily logs keep their date as a name.');
    const folder = id.includes('/') ? id.slice(0, id.lastIndexOf('/') + 1) : '';
    const next = folder + safeName(title);
    if (next === id) return id;
    if (!same(next, id) && [...this.#scan().keys()].some((k) => same(k, next))) throw new Error(`There is already a note called ${titleOf(next)}.`);
    renameSync(this.file(id), this.file(next));
    for (const entry of this.#scan().values()) {
      if (!entry.links.some((l) => same(l, id))) continue;
      const file = this.file(entry.id);
      const { header, body } = split(read(file));
      writeFileAtomic(file, header + outsideCode(body, (part) => part.replace(LINK, (whole, target: string, rest: string) => (same(target.trim(), id) ? `[[${titleOf(next)}${rest}]]` : whole))));
    }
    return next;
  }

  search(text: string, limit = 60): NoteSummary[] {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return this.list().slice(0, limit);
    const hits: { entry: Entry; rank: number }[] = [];
    for (const entry of this.#scan().values()) {
      const title = entry.title.toLowerCase();
      let rank = 0;
      for (const word of words) {
        const found = word.startsWith('#') ? (entry.tags.some((t) => t.toLowerCase().startsWith(word.slice(1))) ? 5 : 0)
          : title.includes(word) ? 10 : entry.tags.some((t) => t.toLowerCase().includes(word)) ? 5 : entry.lower.includes(word) ? 1 : 0;
        if (!found) { rank = 0; break; }
        rank += found;
      }
      if (rank) hits.push({ entry, rank });
    }
    return hits.sort((a, b) => b.rank - a.rank || b.entry.updatedAt.localeCompare(a.entry.updatedAt)).slice(0, limit).map(({ entry }) => summary(entry, words.find((w) => !w.startsWith('#'))));
  }

  /** Every note as a point, and each `[[link]]` as a line. A link to nothing yet is a point too. */
  graph(): NoteGraph {
    const entries = [...this.#scan().values()].filter((e) => !e.id.startsWith(LOG) || e.links.length > 0);
    const byName = new Map(entries.flatMap((e) => [[e.id.toLowerCase(), e.id], [e.title.toLowerCase(), e.id]] as const));
    const nodes = new Map(entries.map((e) => [e.id, { id: e.id, title: e.title, item: e.item, missing: false }]));
    const links = new Map<string, { source: string; target: string }>();
    for (const entry of entries) {
      for (const link of entry.links) {
        const target = byName.get(link.toLowerCase()) ?? link;
        if (target === entry.id) continue;
        if (!nodes.has(target)) nodes.set(target, { id: target, title: link, item: '', missing: true });
        links.set(`${entry.id}\n${target}`, { source: entry.id, target });
      }
    }
    return { nodes: [...nodes.values()], links: [...links.values()] };
  }

  /** The note that `[[name]]` leads to, if there is one. */
  resolve(name: string): string | null {
    return [...this.#scan().keys()].find((id) => same(id, name) || same(titleOf(id), name)) ?? null;
  }

  file(id: string): string {
    if (id.startsWith(LOG)) {
      const day = id.slice(LOG.length);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Unknown note.');
      return join(this.#logs, `${day}.md`);
    }
    const parts = id.split('/');
    if (!id || id.length > 400 || parts.some((p) => !p || p.startsWith('.') || /[\\:*?"<>|\u0000-\u001f]/.test(p))) throw new Error('Unknown note.');
    return join(this.#dir, ...parts.slice(0, -1), `${parts.at(-1)}.md`);
  }

  /** Copies every note's text, for the folder Claude may read. */
  texts(): { id: string; text: string }[] { return [...this.#scan().values()].map((e) => ({ id: e.id, text: e.body })); }

  #credit(id: string, body: string) {
    if (body.trim() && !id.startsWith(LOG)) this.#activity.record('note-written', id, titleOf(id));
  }

  #freeName(name: string): string {
    const taken = new Set([...this.#scan().keys()].map((k) => k.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let n = 2; ; n++) if (!taken.has(`${name} ${n}`.toLowerCase())) return `${name} ${n}`;
  }

  #scan(): Map<string, Entry> {
    const next = new Map<string, Entry>();
    const visit = (folder: string, prefix: string, keep: (name: string) => boolean) => {
      if (!existsSync(folder)) return;
      for (const entry of readdirSync(folder, { withFileTypes: true })) {
        if (entry.name.startsWith('.')) continue;
        if (entry.isDirectory() && prefix !== LOG) { visit(join(folder, entry.name), `${prefix}${entry.name}/`, keep); continue; }
        if (!entry.isFile() || !entry.name.endsWith('.md') || !keep(entry.name)) continue;
        const id = prefix + entry.name.slice(0, -3);
        try {
          const file = join(folder, entry.name);
          const info = statSync(file);
          const stamp = `${info.mtimeMs}/${info.size}`;
          const known = this.#entries.get(id);
          next.set(id, known?.stamp === stamp ? known : parse(id, read(file), stamp, info.mtime));
        } catch { /* The file went away between listing and reading. */ }
      }
    };
    mkdirSync(this.#dir, { recursive: true });
    visit(this.#dir, '', () => true);
    visit(this.#logs, LOG, (name) => /^\d{4}-\d{2}-\d{2}\.md$/.test(name));
    this.#entries = next;
    return next;
  }
}

const read = (file: string) => readFileSync(file, 'utf8').replace(/^\ufeff/, '').replaceAll('\r\n', '\n');
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase() || titleOf(b).toLowerCase() === a.toLowerCase();
const versionOf = (text: string) => createHash('sha1').update(text).digest('hex');

function titleOf(id: string): string {
  if (id.startsWith(LOG)) return `Daily log, ${formatDay(id.slice(LOG.length), { day: 'numeric', month: 'long', year: 'numeric' })}`;
  return id.slice(id.lastIndexOf('/') + 1);
}

function split(text: string): { header: string; body: string } {
  const header = text.match(/^---\n[\s\S]*?\n---(?:\n|$)/)?.[0] ?? '';
  return { header, body: text.slice(header.length) };
}

const itemOf = (header: string): ItemKey => header.match(/^cobalt:\s*(.+)$/m)?.[1]?.trim().replace(/^(['"])(.*)\1$/, '$2') ?? '';

/** Runs `change` on everything but fenced and inline code. */
const outsideCode = (body: string, change: (part: string) => string) => body.split(/(^```[\s\S]*?(?:^```[ \t]*$|$(?![\s\S]))|`[^`\n]+`)/m).map((part, i) => (i % 2 ? part : change(part ?? ''))).join('');

function parse(id: string, text: string, stamp: string, changed: Date): Entry {
  const { header, body } = split(text);
  const links = new Set<string>();
  const tags = new Set<string>();
  outsideCode(body, (part) => {
    for (const m of part.matchAll(LINK)) links.add(m[1]!.trim());
    for (const m of part.matchAll(/(?:^|\s)#([\p{L}\d][\p{L}\d/_-]*)/gu)) if (!/^\d+$/.test(m[1]!)) tags.add(m[1]!);
    return part;
  });
  return { id, title: titleOf(id), item: itemOf(header), body, lower: body.toLowerCase(), tags: [...tags], links: [...links], stamp, updatedAt: changed.toISOString() };
}

function summary(entry: Entry, around?: string): NoteSummary {
  const at = around ? entry.lower.indexOf(around) : -1;
  const from = Math.max(0, at - 50);
  const snippet = entry.body.slice(from, from + 180).replace(/^#{1,6} |[*`]|\[\[|\]\]|^> ?/gm, '').replace(/\s+/g, ' ').trim();
  return { id: entry.id, title: entry.title, item: entry.item, tags: entry.tags, snippet: (from > 0 ? '… ' : '') + snippet, updatedAt: entry.updatedAt };
}

/** A file name that Windows, macOS and Obsidian all accept. */
function safeName(title: string): string {
  const name = title.replace(/[\\/:*?"<>|#^[\]\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120).replace(/^[.\s]+|[.\s]+$/g, '');
  if (!name) return 'Untitled';
  return RESERVED.test(name) ? `${name} note` : name;
}

/** Used by the bridge once the Recycle Bin has refused a file. */
export const deleteNoteFile = (file: string) => rmSync(file, { force: true });
