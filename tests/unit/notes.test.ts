import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { setup } from './helpers.ts';

const LESSON = 'lesson/phases/11-llm-engineering/06-rag';
const start = () => { const s = setup(); return { ...s, dir: join(s.db.dir, 'notes') }; };
/** Changes a file the way another program would, at a later time. */
const outside = (file: string, text: string) => { writeFileSync(file, text); const later = new Date(Date.now() + 5000); utimesSync(file, later, later); };

describe('notes', () => {
  it('keeps one plain file per item, linked by a small header', () => {
    const { notes, dir, activity } = start();
    expect(notes.forItem(LESSON)).toBeNull();
    const { id } = notes.create('RAG: what is "overlap"?', LESSON, 'Overlap keeps context. #rag');
    expect(id).toBe('RAG what is overlap');
    expect(readFileSync(join(dir, `${id}.md`), 'utf8')).toBe(`---\ncobalt: ${LESSON}\n---\nOverlap keeps context. #rag`);
    expect(notes.forItem(LESSON)).toMatchObject({ id, body: 'Overlap keeps context. #rag', item: LESSON });
    expect(notes.list()[0]).toMatchObject({ id, tags: ['rag'], snippet: 'Overlap keeps context. #rag' });
    expect(activity.day('2026-12-29')).toMatchObject([{ kind: 'note-written', points: 1 }]);
  });

  it('never creates two files that Windows would treat as one, or a reserved name', () => {
    const { notes, dir } = start();
    expect(notes.create('Chunking').id).toBe('Chunking');
    expect(notes.create('chunking').id).toBe('chunking 2');
    expect(notes.create('CON').id).toBe('CON note');
    expect(notes.create('  ...  ').id).toBe('Untitled');
    expect(notes.create('../../escape').id).toBe('escape');
    expect(readdirSync(dir)).toHaveLength(5);
  });

  it('keeps both versions when another program changed the file', () => {
    const { notes, dir } = start();
    const first = notes.create('Clash', '', 'one');
    outside(join(dir, 'Clash.md'), 'from Obsidian');
    const saved = notes.save('Clash', 'from Cobalt', first.version);
    expect(saved.conflict).toMatch(/^Clash \(other version/);
    expect(notes.get('Clash').body).toBe('from Cobalt');
    expect(notes.get(saved.conflict!).body).toBe('from Obsidian');
    expect(notes.save('Clash', 'again', saved.version).conflict).toBeNull();
  });

  it('writes the note again if its file was deleted outside while open', () => {
    const { notes } = start();
    const { version } = notes.create('Gone', '', 'x');
    rmSync(notes.file('Gone'));
    expect(notes.save('Gone', 'typed after', version).id).toBe('Gone');
    expect(notes.get('Gone').body).toBe('typed after');
  });

  it('keeps headers written by other programs', () => {
    const { notes, dir } = start();
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'Mine.md'), `---\naliases: [a]\ncobalt: "${LESSON}"\n---\nBody`);
    const note = notes.forItem(LESSON)!;
    notes.save(note.id, 'New body', note.version);
    expect(readFileSync(join(dir, 'Mine.md'), 'utf8')).toBe(`---\naliases: [a]\ncobalt: "${LESSON}"\n---\nNew body`);
  });

  it('finds links both ways, and renaming updates them everywhere but in code', () => {
    const { notes } = start();
    notes.create('Embeddings', '', 'Vectors.');
    notes.create('RAG', '', 'See [[Embeddings]], [[embeddings|these]] and [[Embeddings#Size]].\n\n```\n[[Embeddings]]\n```\n[[Missing]]');
    expect(notes.get('Embeddings').backlinks).toEqual([{ id: 'RAG', title: 'RAG' }]);
    expect(notes.graph()).toEqual({
      nodes: expect.arrayContaining([{ id: 'Embeddings', title: 'Embeddings', item: '', missing: false }, { id: 'Missing', title: 'Missing', item: '', missing: true }]),
      links: expect.arrayContaining([{ source: 'RAG', target: 'Embeddings' }, { source: 'RAG', target: 'Missing' }]),
    });
    expect(notes.rename('Embeddings', 'Vector embeddings')).toBe('Vector embeddings');
    expect(notes.get('RAG').body).toBe('See [[Vector embeddings]], [[Vector embeddings|these]] and [[Vector embeddings#Size]].\n\n```\n[[Embeddings]]\n```\n[[Missing]]');
    expect(notes.rename('Vector embeddings', 'vector Embeddings')).toBe('vector Embeddings');
    expect(() => notes.rename('RAG', 'Vector embeddings')).toThrow(/already/);
  });

  it('searches words and tags, best match first', () => {
    const { notes } = start();
    notes.create('Agents', '', 'Tools and loops. Mentions reranking once.');
    notes.create('Reranking', '', 'Cross encoders #retrieval');
    expect(notes.search('rerank').map((n) => n.id)).toEqual(['Reranking', 'Agents']);
    expect(notes.search('#retrieval').map((n) => n.id)).toEqual(['Reranking']);
    expect(notes.search('nothing here')).toEqual([]);
  });

  it('searches 1,000 notes in under 200 ms', () => {
    const { notes, dir } = start();
    mkdirSync(dir, { recursive: true });
    for (let i = 0; i < 1000; i++) writeFileSync(join(dir, `Note ${i}.md`), `Attention text ${i} `.repeat(60) + (i === 700 ? 'needle' : ''));
    notes.list();
    const from = performance.now();
    expect(notes.search('needle').map((n) => n.id)).toEqual(['Note 700']);
    expect(performance.now() - from).toBeLessThan(200);
  });

  it('lists old daily logs, and refuses paths outside its folder', () => {
    const s = start();
    mkdirSync(join(s.db.dir, 'daily'), { recursive: true });
    writeFileSync(join(s.db.dir, 'daily', '2026-12-20.md'), 'Learned about overlap');
    expect(s.notes.list()).toMatchObject([{ id: 'log:2026-12-20', title: 'Daily log, 20 December 2026' }]);
    const log = s.notes.get('log:2026-12-20');
    s.notes.save(log.id, 'Edited', log.version);
    expect(readFileSync(join(s.db.dir, 'daily', '2026-12-20.md'), 'utf8')).toBe('Edited');
    for (const bad of ['../cobalt', 'a/../../b', 'log:../x', '/etc/passwd']) expect(() => s.notes.get(bad)).toThrow();
    expect(existsSync(join(s.db.dir, 'cobalt.md'))).toBe(false);
  });
});
