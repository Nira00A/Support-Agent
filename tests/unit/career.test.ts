import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { describe, expect, test } from 'vitest';
import { AREAS, DESIGN_STAGES, EMPTY_CARD, matchScore, SENIORITY_LEVELS, totalOf, verdictOf } from '../../src/shared/career.ts';
import { cleanDrawing, inOrder, withoutContact } from '../../src/main/services/coach.ts';
import { stageAt } from '../../src/main/services/interviews.ts';
import { image } from '../../src/main/services/posts.ts';
import { fromWord, readResume } from '../../src/main/services/resumes.ts';
import { content, setup, tempDir } from './helpers.ts';

const RAG = 'phases/11-llm-engineering/06-rag';
const PNG = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]).toString('base64')}`;
const graded = (score: number, areas: readonly string[] = AREAS.technical) => ({ areas: areas.map((area) => ({ area, score, why: 'Because.' })), summary: 'Fine.', good: [], gaps: [], next: '' });
type S = ReturnType<typeof setup>;
const mock = (s: S, more = {}) => s.interviews.start({ kind: 'mock', round: 'technical', topic: '', seniority: 'mid', minutes: 30, ...more }, 'applied-ai-engineer');

describe('scores', () => {
  test('come from the grades', () => {
    expect(totalOf([{ score: 1 }, { score: 5 }])).toBe(50);
    expect([totalOf([{ score: 5 }]), totalOf([{ score: 1 }]), totalOf([])]).toEqual([100, 0, 0]);
    expect([80, 65, 45, 44].map(verdictOf)).toEqual(['Strong yes', 'Yes', 'Nearly there', 'Not yet']);
  });
  test('a match counts what the job insists on twice', () => {
    expect(matchScore([{ must: true, met: 'yes' }, { must: false, met: 'no' }])).toBe(67);
    expect(matchScore([{ must: true, met: 'partly' }])).toBe(50);
    expect(matchScore([])).toBe(0);
  });
  test('grades keep their order, and a missing area is an error', () => {
    const given = [{ area: 'depth', score: 3.4, why: 'b' }, { area: 'Correctness ', score: 4, why: 'a' }];
    expect(inOrder(given, ['Correctness', 'Depth'])).toEqual([{ area: 'Correctness', score: 4, why: 'a' }, { area: 'Depth', score: 3, why: 'b' }]);
    expect(() => inOrder(given, ['Correctness', 'Trade-offs'])).toThrow(/incomplete/);
  });
});

describe('interviews', () => {
  test('a mock asks questions of the right level, easier ones first', () => {
    const s = setup();
    const id = mock(s);
    const round = s.interviews.get(id);
    expect(round.count).toBe(4);
    expect(round.questions).toHaveLength(1);
    const { all } = s.interviews.scene(id);
    const metas = all.map((q) => content().question(q.id!));
    for (const q of metas) { expect(SENIORITY_LEVELS.mid).toContain(q.level); expect(q.coding).toBeFalsy(); expect(['design', 'take-home', 'daily']).not.toContain(q.kind); }
    expect(metas.map((q) => q.level)).toEqual(metas.map((q) => q.level).toSorted());
    expect(new Set(metas.map((q) => q.topic)).size).toBe(4);
    expect(round.turns[0]).toMatchObject({ who: 'interviewer', text: metas[0]!.prompt });
  });

  test('rounds do not repeat each other', () => {
    const s = setup();
    const asked = [mock(s), mock(s), mock(s)].flatMap((id) => s.interviews.scene(id).all.map((q) => q.id));
    expect(new Set(asked).size).toBe(asked.length);
  });

  test('behavioral and topic rounds stay on their subject', () => {
    const s = setup();
    for (const q of s.interviews.scene(mock(s, { round: 'behavioral', minutes: 45 })).all) expect(content().question(q.id!).topic).toBe('behavioral');
    const topic = s.interviews.scene(mock(s, { round: 'topic', topic: 'rag', seniority: 'senior' }));
    for (const q of topic.all) expect(content().question(q.id!).topic).toBe('rag');
    expect(() => mock(s, { round: 'topic', topic: 'nothing' })).toThrow(/no questions/);
  });

  test('two follow-ups, then the next question, then the end', () => {
    const s = setup();
    const id = mock(s, { minutes: 15 });
    const say = (done: boolean) => { s.interviews.answer(id, 'An answer', 30); s.interviews.reply(id, 'And why?', done); };
    say(false); say(false);
    expect(s.interviews.get(id).questions).toHaveLength(1);
    say(false);
    expect(s.interviews.get(id)).toMatchObject({ status: 'running', usedSeconds: 90 });
    expect(s.interviews.get(id).questions).toHaveLength(2);
    say(true);
    expect(s.interviews.get(id).status).toBe('asked');
    expect(() => s.interviews.answer(id, 'More', 1)).toThrow(/over/);
  });

  test('an answer without a reply waits, and time that runs out ends the round', () => {
    const s = setup();
    const id = mock(s, { minutes: 15 });
    s.interviews.answer(id, 'One', 15 * 60);
    expect(s.interviews.get(id).waiting).toBe(true);
    expect(() => s.interviews.answer(id, 'Two', 1)).toThrow(/waiting/);
    s.interviews.reply(id, 'Thank you.', false);
    expect(s.interviews.get(id)).toMatchObject({ status: 'asked', waiting: false });
  });

  test('ending early needs an answer, and a score fills the notebook', () => {
    const s = setup();
    const id = mock(s);
    expect(() => s.interviews.end(id)).toThrow(/Answer at least once/);
    s.interviews.answer(id, 'One', 60);
    s.interviews.end(id);
    s.interviews.finish(id, { ...graded(4), gaps: [{ title: 'Recall and precision', detail: 'They differ.', topic: 'evaluation' }, { title: 'Odd', detail: 'Topic made up.', topic: 'nope' }] });
    expect(s.interviews.get(id)).toMatchObject({ status: 'done', total: 75, verdict: 'Yes' });
    expect(s.mistakes.list().map((m) => [m.title, m.topic, m.source, m.route]).toSorted()).toEqual([['Odd', '', 'interview', `interview/${id}`], ['Recall and precision', 'evaluation', 'interview', `interview/${id}`]]);
    expect(s.activity.day('2026-12-29')).toMatchObject([{ kind: 'interview-done', points: 3 }]);
  });

  test('a design round keeps one problem and its drawing, and walks through the stages', () => {
    const s = setup();
    const id = s.interviews.start({ kind: 'design', round: 'technical', topic: '', seniority: 'senior', minutes: 45 }, 'applied-ai-engineer');
    const { all } = s.interviews.scene(id);
    expect(all).toHaveLength(1);
    expect(content().question(all[0]!.id!).kind).toBe('design');
    for (let i = 0; i < 4; i++) { s.interviews.answer(id, 'Part', 60); s.interviews.reply(id, 'Go on.', true); }
    expect(s.interviews.get(id).status).toBe('running');
    const board = { cards: [{ id: 'a', text: 'API', color: 'blue' as const, x: 0, y: 0, w: 100, h: 50 }], lines: [] };
    s.interviews.saveBoard(id, board);
    expect(s.interviews.board(id)).toEqual(board);
    expect(DESIGN_STAGES.reduce((n, d) => n + d.share, 0)).toBeCloseTo(1);
    expect([0, 0.13, 0.3, 0.99, 3].map((part) => stageAt(part * 45 * 60, 45).id)).toEqual(['requirements', 'numbers', 'outline', 'wrap-up', 'wrap-up']);
    const own = s.interviews.start({ kind: 'design', round: 'technical', topic: '', seniority: 'mid', minutes: 30, own: 'Design a parking app\nwith cameras' }, 'applied-ai-engineer');
    expect(s.interviews.get(own).title).toBe('Design a parking app');
  });
});

describe('mistakes', () => {
  test('a missed question shares its own review', () => {
    const s = setup();
    const q = content().index.questions[0]!;
    s.learning.answerQuestion(q.id, 'solid', '');
    expect(s.mistakes.list()).toEqual([]);
    s.learning.answerQuestion(q.id, 'missed', '');
    const [m] = s.mistakes.list();
    expect(m).toMatchObject({ source: 'question', title: q.title, due: '2026-12-30', step: 0, fixed: false, route: `question/${q.id}` });
    expect(() => s.mistakes.rate(m!.id, 'solid')).toThrow(/question itself/);
    s.mistakes.remove(m!.id);
    expect(s.learning.dueReviews('2026-12-31')).toEqual([q.id]);
  });

  test('wrong quiz answers come back until they are right four times', () => {
    const s = setup();
    const quiz = content().quiz(RAG)!;
    s.learning.submitQuiz(RAG, quiz.map((q, i) => (i === 0 ? (q.correct + 1) % q.options.length : q.correct)));
    const [m] = s.mistakes.list();
    expect(m).toMatchObject({ source: 'quiz', title: quiz[0]!.question, route: `lesson/${RAG}`, due: '2026-12-30' });
    expect(m!.gap).toContain(quiz[0]!.options[quiz[0]!.correct]!);
    expect(s.today.get().weakPoints).toBe(0);
    for (const day of ['2026-12-30', '2027-01-02', '2027-01-09', '2027-01-30']) { s.goTo(day); expect(s.today.get().weakPoints).toBe(1); s.mistakes.rate(m!.id, 'solid'); }
    expect(s.mistakes.list()[0]).toMatchObject({ fixed: true, due: null });
    expect(s.activity.day('2027-01-30').map((e) => e.kind)).toEqual(['mistake-fixed']);
    s.learning.submitQuiz(RAG, quiz.map((q) => (q.correct + 1) % q.options.length));
    expect(s.mistakes.list()).toHaveLength(quiz.length);
    expect(s.mistakes.list().every((x) => !x.fixed)).toBe(true);
  });

  test('own entries keep a note', () => {
    const s = setup();
    const id = s.mistakes.addOwn({ title: 'KV cache size', topic: 'inference-serving', gap: '' });
    s.mistakes.addOwn({ title: 'Another', topic: '', gap: '' });
    s.mistakes.note(id, 'layers x heads');
    expect(s.mistakes.list().find((m) => m.id === id)).toMatchObject({ note: 'layers x heads', source: 'own' });
  });
});

describe('take-homes', () => {
  test('the folder holds the brief, and handing in needs work', () => {
    const s = setup();
    const [first] = s.takeHomes.library('applied-ai-engineer');
    const id = s.takeHomes.start({ question: first!.id, minutes: 90, seniority: 'mid' });
    const dir = s.takeHomes.dir(id);
    expect(readFileSync(join(dir, 'BRIEF.md'), 'utf8')).toContain('1.5 hours');
    expect(s.takeHomes.get(id)).toMatchObject({ status: 'running', answer: null, endsAt: new Date(s.clock.now.getTime() + 90 * 60_000).toISOString() });
    expect(() => s.takeHomes.handIn(id)).toThrow(/nothing in the folder/);
    writeFileSync(join(dir, 'main.py'), 'print(1)');
    writeFileSync(join(dir, '.env'), 'KEY=1'); writeFileSync(join(dir, 'credentials.json'), '{}'); writeFileSync(join(dir, 'data.bin'), 'x');
    mkdirSync(join(dir, 'node_modules')); writeFileSync(join(dir, 'node_modules', 'a.js'), '1');
    mkdirSync(join(dir, 'src')); writeFileSync(join(dir, 'src', 'b.py'), '2');
    expect(s.takeHomes.get(id).files.map((f) => f.path)).toEqual(['NOTES.md', 'main.py', 'src/b.py']);
    s.takeHomes.handIn(id);
    expect(s.takeHomes.get(id).status).toBe('handed-in');
    expect(s.takeHomes.get(id).answer).toContain('## Short answer');
    s.takeHomes.finish(id, { ...graded(3, AREAS['take-home']), questions: ['Why?'] });
    expect(s.takeHomes.get(id)).toMatchObject({ status: 'done', total: 50, result: { questions: ['Why?'] } });
  });
});

describe('revision sheets', () => {
  test('are made from the lesson', () => {
    const s = setup();
    const sheet = s.sheets.get(RAG);
    expect(sheet.by).toBe('lesson');
    expect(sheet.points.length).toBeGreaterThan(3);
    expect(sheet.terms[0]).toMatchObject({ term: 'RAG' });
    expect(sheet.terms[0]!.meaning).toMatch(/^Retrieve relevant documents/);
    expect(sheet.recall.length).toBeGreaterThan(0);
    s.sheets.save({ ...sheet, by: 'claude', idea: 'New' });
    expect(s.sheets.get(RAG).idea).toBe('New');
    s.sheets.reset(RAG);
    expect(s.sheets.get(RAG).by).toBe('lesson');
  });
  test('almost every lesson on a path has something to revise', () => {
    const s = setup();
    const ids = content().index.lessons.map((l) => l.id);
    const empty = s.sheets.many(ids).filter((x) => x.points.length + x.terms.length + x.recall.length === 0);
    expect(empty.length).toBeLessThan(ids.length * 0.03);
  });
});

describe('projects and readiness', () => {
  test('each role has a project whose milestones can be proved', () => {
    const s = setup();
    expect(s.projects.list().map((p) => p.role).toSorted()).toEqual(content().index.roles.map((r) => r.id).toSorted());
    s.projects.tick('applied-ai-engineer', 'scope', 'https://example.com/repo');
    expect(s.projects.get('applied-ai-engineer')).toMatchObject({ startedOn: '2026-12-29', ticks: { scope: { on: '2026-12-29', proof: 'https://example.com/repo' } } });
    expect(s.activity.day('2026-12-29').map((e) => e.kind)).toEqual(['milestone-done']);
    s.projects.tick('applied-ai-engineer', 'scope', null);
    expect(s.activity.day('2026-12-29')).toEqual([]);
    expect(() => s.projects.tick('applied-ai-engineer', 'nope', 'x')).toThrow();
  });

  test('starts at zero and says so', () => {
    const bars = setup().readiness.get('applied-ai-engineer');
    expect(bars.map((b) => [b.seniority, b.score, b.thin])).toEqual([['junior', 0, true], ['mid', 0, true], ['senior', 0, true]]);
    for (const b of bars) { expect(b.parts.reduce((n, p) => n + p.weight, 0)).toBe(100); expect(b.parts.every((p) => p.next)).toBe(true); }
  });

  test('a senior round counts for every level below it, and a junior one only for juniors', () => {
    const s = setup();
    const round = (seniority: 'junior' | 'senior', score: number) => { const id = mock(s, { seniority }); s.interviews.answer(id, 'a', 1); s.interviews.end(id); s.interviews.finish(id, graded(score)); };
    round('junior', 5);
    const part = () => s.readiness.get('applied-ai-engineer').map((b) => b.parts.find((p) => p.id === 'mocks')!.value);
    expect(part()).toEqual([1 / 3, 0, 0]);
    round('senior', 5);
    expect(part()).toEqual([2 / 3, 1 / 3, 1 / 3]);
    expect(s.readiness.get('applied-ai-engineer')[0]!.thin).toBe(false);
  });

  test('everything done is 100', () => {
    const s = setup();
    const role = content().role('ai-developer-relations-engineer');
    for (const stage of s.learning.path(role.id)) for (const l of stage.levels) s.learning.setKnown(l.lesson.id, true);
    for (const q of content().index.questions) if (role.topics.includes(q.topic) && q.kind !== 'daily') s.db.run('INSERT INTO answers (question_id, topic, at, rating, text) VALUES (?, ?, ?, ?, ?)', q.id, q.topic, 'x', 'solid', '');
    for (let i = 0; i < 40; i++) s.activity.record('leetcode-solved', `p${i}`, 'P');
    for (const kind of ['mock', 'mock', 'mock', 'design', 'design'] as const) { const id = s.interviews.start({ kind, round: 'technical', topic: '', seniority: 'senior', minutes: 30 }, role.id); s.interviews.answer(id, 'a', 1); s.interviews.end(id); s.interviews.finish(id, graded(5, kind === 'mock' ? AREAS.technical : AREAS.design)); }
    for (const m of s.projects.get(role.id).milestones) s.projects.tick(role.id, m.id, 'done');
    expect(s.readiness.get(role.id).map((b) => b.score)).toEqual([100, 100, 100]);
  });
});

describe('company plans', () => {
  const body = { summary: '', rounds: [], topics: [], days: [{ title: 'One', tasks: [{ text: 'Read', kind: 'other' as const, ref: '' }] }], ask: [] };
  test('fit the days that are left', () => {
    const s = setup();
    expect([null, '2026-12-29', '2027-01-03', '2027-03-01'].map((d) => s.companies.days(d))).toEqual([7, 1, 5, 14]);
    expect(() => s.companies.days('2026-12-01')).toThrow(/passed/);
    const id = s.companies.save({ company: 'Acme', role: 'applied-ai-engineer', seniority: 'mid', interviewOn: '2027-01-03', posting: 'x' }, body);
    s.companies.tick(id, '0.0', true); s.companies.tick(id, '0.0', true);
    expect(s.companies.get(id).done).toEqual(['0.0']);
    expect(() => s.companies.tick(id, '3.0', true)).toThrow();
    expect(s.calendar.items('2027-01-01', '2027-01-31').find((i) => i.kind === 'company')).toMatchObject({ title: 'Interview at Acme', start: '2026-12-29', end: '2027-01-03', progress: 1 });
  });
});

describe('posts', () => {
  test('keep their pictures in the data folder', () => {
    const s = setup();
    const id = s.posts.save({ text: 'Hello', wishes: '', picture: { type: 'card', card: EMPTY_CARD } });
    s.posts.addShot(id, PNG); s.posts.addShot(id, PNG);
    expect(s.posts.get(id).shots).toEqual(['screenshot-1.png', 'screenshot-2.png']);
    expect(s.posts.shot(id, 'screenshot-1.png')).toBe(PNG);
    s.posts.removeShot(id, 'screenshot-1.png'); s.posts.addShot(id, PNG);
    expect(s.posts.get(id).shots.toSorted()).toEqual(['screenshot-1.png', 'screenshot-2.png']);
    expect(() => s.posts.shot(id, '../../settings')).toThrow();
    expect(() => image('data:image/png;base64,aGVsbG8=')).toThrow(/PNG, JPG or GIF/);
  });
  test('shared once a day counts once, and can be taken back', () => {
    const s = setup();
    const id = s.posts.save({ text: 'Hello', wishes: '', picture: null });
    s.posts.shared(id, true); s.posts.shared(id, true);
    expect(s.activity.day('2026-12-29')).toHaveLength(1);
    s.posts.shared(id, false);
    expect(s.activity.day('2026-12-29')).toEqual([]);
  });
  test('drawings can only be shapes', () => {
    expect(cleanDrawing('Here: <svg width="10" viewBox="0 0 10 10"><rect fill="url(#g)"/></svg> done')).toBe('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200" viewBox="0 0 10 10"><rect fill="url(#g)"/></svg>');
    for (const bad of ['no drawing', '<svg><script>1</script></svg>', '<svg><image href="https://x.y/z.png"/></svg>', '<svg onload="x()"></svg>', '<svg><rect fill="url(https://x.y)"/></svg>']) expect(() => cleanDrawing(bad)).toThrow(/could not be used/);
  });
});

describe('resumes', () => {
  const xml = `<w:document><w:p><w:t>Ada &amp; Co</w:t></w:p><w:p><w:t>${'Built a search service. '.repeat(8)}</w:t></w:p></w:document>`;
  /** The smallest ZIP archive that Word itself could have written. */
  const zip = (name: string, data: string) => {
    const packed = deflateRawSync(Buffer.from(data));
    const file = Buffer.from(name);
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50); local.writeUInt16LE(8, 8); local.writeUInt32LE(packed.length, 18); local.writeUInt16LE(file.length, 26);
    const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50); central.writeUInt16LE(8, 10); central.writeUInt32LE(packed.length, 20); central.writeUInt16LE(file.length, 28);
    const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(1, 10); end.writeUInt32LE(30 + file.length + packed.length, 16);
    return Buffer.concat([local, file, packed, central, file, end]);
  };
  test('read Word and text files', async () => {
    expect(fromWord(zip('word/document.xml', xml))).toMatch(/^Ada & Co\nBuilt a search service/);
    expect(() => fromWord(zip('other.xml', xml))).toThrow(/could not be read/);
    expect(() => fromWord(Buffer.from('nothing'))).toThrow(/could not be read/);
    const file = join(tempDir(), 'My CV.docx');
    writeFileSync(file, zip('word/document.xml', xml));
    expect((await readResume(file)).name).toBe('My CV');
    const short = join(tempDir(), 'a.txt'); writeFileSync(short, 'Hi');
    await expect(readResume(short)).rejects.toThrow(/almost no text/);
  });
  test('read a PDF', async () => {
    const text = 'Built a retrieval service for two hundred thousand documents and measured recall at ten';
    const objects = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>', (() => { const c = `BT /F1 12 Tf 50 700 Td (${text}) Tj 0 -20 Td (Python, PyTorch, evaluation) Tj ET`; return `<</Length ${c.length}>>stream\n${c}\nendstream`; })(), '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
    let pdf = '%PDF-1.4\n'; const at: number[] = [];
    objects.forEach((o, i) => { at.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const start = pdf.length;
    pdf += `xref\n0 6\n0000000000 65535 f \n${at.map((a) => `${String(a).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`;
    const file = join(tempDir(), 'cv.pdf'); writeFileSync(file, pdf);
    const read = await readResume(file);
    expect(read.text).toContain(text); expect(read.text).toContain('Python, PyTorch');
  });
  test('contact details stay on the PC, years do not count as phone numbers', () => {
    expect(withoutContact('ada@example.com, +49 170 1234567, (555) 123-4567, 2019 - 2022, 200,000 users')).toBe('[email], [phone], [phone], 2019 - 2022, 200,000 users');
  });
});

test('statistics follow how far each application came', () => {
  const s = setup();
  const [linkedin, indeed] = s.applications.platforms();
  const resume = s.resumes.save({ name: 'General', text: 'x' });
  const base = { company: 'A', role: 'R', location: '', link: '', contact: '', nextStep: '', nextStepOn: null, notes: '' };
  const add = (platformId: number, resumeId: number | null = null) => s.applications.save({ ...base, platformId, status: 'applied', appliedOn: '2026-12-20', resumeId });
  const move = (id: number, status: 'interview' | 'rejected' | 'offer' | 'withdrawn' | 'assessment') => { const a = s.applications.list().find((x) => x.id === id)!; s.applications.save({ ...a, status }); };
  const first = add(linkedin!.id, resume); add(linkedin!.id); const third = add(indeed!.id); const fourth = add(indeed!.id, resume);
  s.applications.save({ ...base, platformId: linkedin!.id, status: 'saved', appliedOn: null });
  move(first, 'interview'); s.goTo('2027-01-05'); move(first, 'rejected');
  move(third, 'rejected'); move(fourth, 'withdrawn');
  expect(s.applications.stats()).toMatchObject({
    sent: 4, replied: 1, interviews: 1, offers: 0, rejected: 2, waiting: 1, daysToReply: 9,
    sites: [{ name: linkedin!.name, sent: 2, replied: 1, interviews: 1 }, { name: indeed!.name, sent: 2, replied: 0 }], resumes: [{ name: 'General', sent: 2, replied: 1 }],
  });
  expect(s.applications.stats().weeks.reduce((n, w) => n + w.sent, 0)).toBe(4);
  expect(s.resumes.list()[0]!.applications).toBe(2);
  s.resumes.remove(resume);
  expect(s.applications.list().every((a) => a.resumeId === null)).toBe(true);
});
