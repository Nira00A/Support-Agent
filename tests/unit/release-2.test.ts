import { cpSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Db, listBackups } from '../../src/main/services/database.ts';
import { createServices } from '../../src/main/services/index.ts';
import { levelOf } from '../../src/shared/scoring.ts';
import { checkScript, content, setup, tempDir } from './helpers.ts';

const RAG = 'phases/11-llm-engineering/06-rag';
const DAY = '2026-12-29';

it('opens a real release 1 folder with nothing lost', () => {
  const dir = tempDir();
  cpSync(join(import.meta.dirname, '..', 'fixtures', 'release-1'), dir, { recursive: true });
  const now = () => new Date(`${DAY}T10:00:00`);
  const s = createServices({ db: Db.open(dir, now()), content: content(), checkScript, now });
  expect(listBackups(dir)[0]).toContain('before-update-6');
  expect(s.settings.get()).toMatchObject({ onboarded: true, interviewOn: '2027-02-01', leetcodeInPlan: true });
  expect(s.learning.progress(RAG)).toMatchObject({ completed: true, bestQuiz: { score: 5, total: 5 } });
  expect(s.learning.map(s.settings.get()).flatMap((x) => x.levels).find((l) => l.lesson.id === RAG)!.stars).toEqual({ notes: true, quiz: true, questions: 3 });
  expect(s.applications.list()).toMatchObject([{ company: 'Acme', status: 'interview' }]);
  expect(s.roadmaps.list(() => false)).toHaveLength(1);
  expect(s.notes.get('log:2026-12-20').body).toBe('Chunk overlap matters.');
  // 1 read, 1 quiz, 3 answers, 3 for the level, 1 log and 1 application
  expect(s.activity.days('2026-12-01', '2026-12-31').reduce((n, d) => n + d.points, 0)).toBe(10);
  expect(s.today.get().items.length).toBeGreaterThan(0);
  s.db.close();
});

it('works out levels at their edges', () => {
  expect(levelOf(0)).toEqual({ level: 1, into: 0, size: 20 });
  expect(levelOf(19).level).toBe(1);
  expect(levelOf(20)).toEqual({ level: 2, into: 0, size: 40 });
  expect(levelOf(350)).toEqual({ level: 6, into: 50, size: 120 });
});

describe('collections', () => {
  it('stars, playlists and an order that sticks', () => {
    const { collections: c } = setup();
    const [one, two] = content().index.questions.map((q) => q.id) as [string, string];
    c.star('question', one, true); c.star('question', one, true); c.star('question', two, true); c.star('question', two, false);
    expect(c.stars('question')).toEqual([one]);
    const id = c.savePlaylist({ title: 'RAG round', questions: ['b', 'a', 'b'] });
    c.savePlaylist({ id, title: 'RAG round 1', questions: ['a', 'b', 'c'] });
    expect(c.playlists()).toEqual([{ id, title: 'RAG round 1', questions: ['a', 'b', 'c'] }]);
    c.removePlaylist(id);
    expect(c.playlists()).toEqual([]);
  });

  it('turns a goal into a path that starts with what it needs', () => {
    const s = setup();
    const focus = s.collections.setFocus('Pass a RAG interview')!;
    const ids = focus.steps.map((x) => x.id);
    expect(ids).toContain(RAG);
    const order = (id: string) => content().index.lessons.findIndex((l) => l.id === id);
    expect(ids).toEqual([...ids].sort((a, b) => order(a) - order(b)));
    for (const need of content().lesson(RAG).needs) expect(ids).toContain(need);
    expect(ids.length).toBeLessThanOrEqual(12);
    s.learning.setKnown(RAG, true);
    expect(s.collections.focus()!.steps.find((x) => x.id === RAG)!.done).toBe(true);
    expect(() => s.collections.setFocus('zzzz qqqq')).toThrow(/No lesson matches/);
    expect(s.collections.focus()!.goal).toBe('Pass a RAG interview');
    s.collections.clearFocus();
    expect(s.collections.focus()).toBeNull();
  });
});

describe('leetcode', () => {
  const solve = (titleSlug: string, day: string) => ({ titleSlug, title: titleSlug, timestamp: String(new Date(`${day}T09:00:00`).getTime() / 1000) });

  it('records synced solves on the day they happened, once', () => {
    const s = setup();
    expect(s.leetcode.record([solve('two-sum', '2026-12-27'), solve('odd-one', DAY)])).toBe(2);
    expect(s.leetcode.record([solve('two-sum', '2026-12-28')])).toBe(0);
    expect(s.activity.days('2026-12-27', DAY)).toEqual([{ day: '2026-12-27', points: 2 }, { day: DAY, points: 2 }]);
    expect(s.leetcode.state().solved.map((x) => x.slug).sort()).toEqual(['odd-one', 'two-sum']);
  });

  it('brings recent solves back for review, but not a long history', () => {
    const s = setup();
    s.leetcode.record([solve('two-sum', DAY), solve('valid-anagram', '2026-01-02')]);
    expect(s.leetcode.due('2026-12-30')).toEqual(['two-sum']);
    s.goTo('2026-12-30');
    s.leetcode.review('two-sum', 'solid');
    expect(s.leetcode.due('2026-12-30')).toEqual([]);
    expect(s.learning.dueReviews('2027-12-30')).toEqual([]);
  });

  it('lets a tick by hand be taken back, but not a synced one', () => {
    const s = setup();
    s.leetcode.mark('two-sum', true);
    expect(s.activity.day(DAY)).toHaveLength(1);
    s.leetcode.mark('two-sum', false);
    expect(s.leetcode.state().solved).toEqual([]);
    expect(s.activity.day(DAY)).toEqual([]);
    s.leetcode.record([solve('two-sum', DAY)]);
    expect(() => s.leetcode.mark('two-sum', false)).toThrow(/LeetCode/);
    expect(() => s.leetcode.mark('../x', true)).toThrow();
  });

  it('gives the plan its share, in NeetCode 150 order', () => {
    const s = setup();
    s.leetcode.mark('contains-duplicate', true);
    const plan = () => s.today.get().items.filter((i) => i.kind === 'leetcode').map((i) => i.id);
    expect(plan()[0]).toBe('valid-anagram');
    s.leetcode.mark('valid-anagram', true);
    expect(s.today.get().items.find((i) => i.id === 'valid-anagram')!.done).toBe(true);
    s.settings.update({ leetcodeInPlan: false });
    s.today.replan();
    expect(plan()).toEqual(['valid-anagram']);
  });

  it('keeps own lists', () => {
    const s = setup();
    const id = s.leetcode.saveList({ title: 'Google', slugs: ['two-sum', 'two-sum', 'lru-cache'] });
    expect(s.leetcode.state().lists).toEqual([{ id, title: 'Google', slugs: ['two-sum', 'lru-cache'] }]);
    s.leetcode.removeList(id);
    expect(s.leetcode.state().lists).toEqual([]);
  });
});

describe('courses', () => {
  const add = () => { const s = setup(); return { s, id: s.courses.add({ title: 'Course', playlist: 'PL1', videos: [{ id: 'aaaaaaaaaaa', title: 'One' }, { id: 'bbbbbbbbbbb', title: 'Two' }] }) }; };

  it('remembers the place, marks a video near its end, and gives its point once', () => {
    const { s, id } = add();
    s.courses.progress(id, 'aaaaaaaaaaa', 100, 1000);
    expect(s.courses.get(id).videos[0]).toMatchObject({ seconds: 100, watched: false });
    s.courses.progress(id, 'aaaaaaaaaaa', 930, 1000);
    s.courses.progress(id, 'aaaaaaaaaaa', 5, 1000);
    expect(s.courses.get(id).videos[0]).toMatchObject({ seconds: 5, watched: true });
    expect(s.activity.day(DAY)).toMatchObject([{ kind: 'video-watched', title: 'One' }]);
  });

  it('keeps progress when the playlist is read again', () => {
    const { s, id } = add();
    s.courses.watched(id, 'aaaaaaaaaaa', true);
    s.courses.setVideos(id, [{ id: 'ccccccccccc', title: 'New' }, { id: 'aaaaaaaaaaa', title: '' }]);
    expect(s.courses.get(id).videos).toMatchObject([{ id: 'ccccccccccc', watched: false }, { id: 'aaaaaaaaaaa', title: 'One', watched: true }, { id: 'bbbbbbbbbbb' }]);
  });
});

describe('calendar', () => {
  const only = (s: ReturnType<typeof setup>, kind: string) => s.calendar.items('2026-12-01', '2027-03-31').filter((i) => i.kind === kind);

  it('shows interviews, next steps, courses, own events and hackathons with progress', () => {
    const s = setup();
    s.settings.update({ interviewOn: '2027-02-01' });
    s.applications.save({ platformId: 1, company: 'Acme', role: 'AI', status: 'interview', appliedOn: null, location: '', link: '', contact: '', nextStep: 'Call', nextStepOn: '2026-12-31', notes: '' });
    const course = s.courses.add({ title: 'Course', playlist: '', videos: [{ id: 'aaaaaaaaaaa', title: 'One' }, { id: 'bbbbbbbbbbb', title: 'Two' }] });
    s.courses.schedule(course, DAY, '2027-01-05');
    s.courses.watched(course, 'aaaaaaaaaaa', true);
    const own = s.calendar.save({ title: 'Mock', startsOn: '2027-01-02', endsOn: '2027-01-02', progress: 40, color: 'green', details: '' });
    expect(only(s, 'interview')).toMatchObject([{ start: '2027-02-01' }]);
    expect(only(s, 'step')).toMatchObject([{ title: 'Acme: Call', start: '2026-12-31', movable: true }]);
    expect(only(s, 'course')).toMatchObject([{ progress: 0.5, end: '2027-01-05' }]);
    expect(only(s, 'event')).toMatchObject([{ id: `event:${own}`, progress: 0.4 }]);
    expect(only(s, 'stage').length).toBeGreaterThan(1);
  });

  it('includes a bar that starts before and ends after the month', () => {
    const s = setup();
    s.calendar.save({ title: 'Long', startsOn: '2026-11-01', endsOn: '2027-06-01', progress: 0, color: 'blue', details: '' });
    expect(s.calendar.items('2026-12-01', '2026-12-31').filter((i) => i.kind === 'event')).toHaveLength(1);
    expect(s.calendar.items('2027-06-02', '2027-06-30').filter((i) => i.kind === 'event')).toHaveLength(0);
    expect(() => s.calendar.save({ title: 'Back', startsOn: '2026-12-10', endsOn: '2026-12-01', progress: 0, color: 'blue', details: '' })).toThrow(/ends before/);
  });

  it('moves a bar whole, and refuses ones that belong to a site', () => {
    const s = setup();
    const id = s.calendar.save({ title: 'Trip', startsOn: '2026-12-30', endsOn: '2027-01-02', progress: 0, color: 'blue', details: '' });
    s.calendar.move(`event:${id}`, '2027-01-30');
    expect(only(s, 'event')).toMatchObject([{ start: '2027-01-30', end: '2027-02-02' }]);
    s.hackathons.merge([{ id: 'devpost/x', site: 'Devpost', title: 'X', url: 'https://x.devpost.com/', startsOn: '2027-01-01', endsOn: '2027-01-10', place: '', online: true, themes: [], prize: '' }]);
    s.hackathons.join('devpost/x', true);
    expect(only(s, 'hackathon')).toMatchObject([{ progress: 0, movable: false }]);
    expect(() => s.calendar.move('hackathon:devpost/x', '2027-01-05')).toThrow(/cannot be moved/);
  });
});

describe('hackathons', () => {
  const one = { id: 'devpost/x', site: 'Devpost', title: 'X', url: 'https://x.devpost.com/', startsOn: null, endsOn: '2027-01-05', place: '', online: true, themes: ['AI'], prize: '' };

  it('measures progress by its steps and gives a point once each', () => {
    const s = setup();
    s.hackathons.merge([one]);
    s.hackathons.join(one.id, true);
    const steps = () => s.hackathons.get(one.id).steps;
    expect(steps().map((x) => x.text)).toEqual(['Choose an idea', 'Collect the data', 'Build it', 'Record a demo', 'Submit']);
    s.hackathons.tick(steps()[0]!.id, true); s.hackathons.tick(steps()[0]!.id, false); s.hackathons.tick(steps()[0]!.id, true);
    expect(s.activity.day(DAY)).toHaveLength(1);
    s.hackathons.setSteps(one.id, [{ id: steps()[0]!.id, text: 'Pick', done: true }, { text: 'New', done: false }]);
    expect(steps()).toMatchObject([{ text: 'Pick', done: true }, { text: 'New', done: false }]);
  });

  it('keeps joined ones and their steps through an update, and drops ended ones that were not', () => {
    const s = setup();
    s.hackathons.merge([one, { ...one, id: 'devpost/y', title: 'Y' }]);
    s.hackathons.join(one.id, true);
    s.hackathons.merge([{ ...one, title: 'X, extended', endsOn: '2027-01-20' }]);
    expect(s.hackathons.get(one.id)).toMatchObject({ joined: true, title: 'X, extended', endsOn: '2027-01-20' });
    expect(s.hackathons.get(one.id).steps).toHaveLength(5);
    s.goTo('2027-02-01');
    s.hackathons.merge([]);
    expect(s.hackathons.list().map((h) => h.id)).toEqual([one.id]);
  });

  it('reminds at 7, 3 and 1 days and on the day', () => {
    const s = setup();
    s.hackathons.merge([one]);
    s.hackathons.join(one.id, true);
    expect(s.hackathons.deadlines(DAY)).toMatchObject([{ id: one.id, daysLeft: 7 }]);
    expect(s.hackathons.deadlines('2026-12-28')).toEqual([]);
    expect(s.hackathons.deadlines('2027-01-05')).toMatchObject([{ daysLeft: 0 }]);
    expect(s.hackathons.deadlines('2027-01-06')).toEqual([]);
  });
});

describe('questions written by Claude', () => {
  const draft = { title: 'Why does recall fall after a re-embed?', topic: 'rag', kind: 'debug' as const, level: 3 as const, minutes: 10, prompt: 'Recall fell.', answer: 'Mixed vectors.', followUps: 'How would you roll back?', mistakes: 'Blaming the model.' };

  it('join practice, reviews and search, and leave cleanly', () => {
    const s = setup();
    const [id] = s.questions.add([draft], RAG).added;
    expect(id).toMatch(/^claude\//);
    expect(content().question(id!)).toMatchObject({ origin: 'claude', lessons: [RAG], answer: [{ title: 'Answer' }, { title: 'Follow-ups' }, { title: 'Common wrong answers' }] });
    expect(content().search('re-embed').map((h) => h.id)).toContain(id);
    s.learning.answerQuestion(id!, 'missed', '');
    expect(s.learning.dueReviews('2026-12-30')).toEqual([id]);
    s.questions.remove(id!);
    expect(content().findQuestion(id!)).toBeUndefined();
    expect(s.learning.dueReviews('2026-12-30')).toEqual([]);
    expect(() => s.questions.remove(content().index.questions[0]!.id)).toThrow();
  });

  it('refuses repeats and unknown topics, and survives a restart', () => {
    const s = setup();
    expect(s.questions.add([draft, { ...draft, title: 'WHY does recall fall after a re-embed' }]).added).toHaveLength(1);
    const odd = s.questions.add([{ ...draft, title: 'Other', topic: 'cooking' }]).added[0]!;
    expect(content().question(odd).topic).toBe('scenarios');
    expect(content().index.questions.filter((q) => q.origin === 'claude')).toHaveLength(2);
    const again = createServices({ db: s.db, content: content(), checkScript, now: () => s.clock.now });
    expect(content().index.questions.filter((q) => q.origin === 'claude')).toHaveLength(2);
    expect(again.questions.count()).toBe(2);
    setup();
    expect(content().index.questions.filter((q) => q.origin === 'claude')).toHaveLength(0);
  });

  it('puts a coding problem in a folder with its own checks', () => {
    const s = setup();
    const [id] = s.questions.add([{ ...draft, kind: 'coding', title: 'Chunk a list', starter: 'def chunk(xs, n):\n    pass\n', tests: 'from submission import chunk\nassert chunk([1, 2, 3], 2) == [[1, 2], [3]]\n' }]).added;
    expect(content().question(id!).coding).toBe(true);
    expect(s.exercises.prepare(id!)).toContain(join('exercises', 'claude-'));
  });
});
