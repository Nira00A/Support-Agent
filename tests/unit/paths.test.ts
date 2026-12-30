import { describe, expect, it } from 'vitest';
import { planDay, forecast, type PlanInput } from '../../src/main/services/planner.ts';
import { content, setup } from './helpers.ts';

const { index } = content();
const clusters = new Map(index.clusters.map((c) => [c.id, c]));
const lessonsOf = (role: string) => index.paths.find((p) => p.role === role)!.clusters.flatMap((c) => clusters.get(c)!.lessons);

describe('role paths', () => {
  it('has one for every role in Settings, from scratch to advanced', () => {
    expect(index.paths.map((p) => p.role)).toEqual(index.roles.map((r) => r.id));
    for (const p of index.paths) {
      const levels = p.clusters.map((c) => clusters.get(c)!.level);
      expect(levels, p.role).toEqual([...levels].sort());
      expect([...new Set(levels)], p.role).toEqual([1, 2, 3]);
      expect(lessonsOf(p.role).length, p.role).toBeGreaterThan(80);
    }
    // One order for all, so the paths can be drawn as lines on one map.
    for (const p of index.paths) expect(p.clusters, p.role).toEqual(index.clusters.map((c) => c.id).filter((c) => p.clusters.includes(c)));
    // No two roles share the same path.
    expect(new Set(index.paths.map((p) => [...p.clusters].sort().join())).size).toBe(index.roles.length);
  });

  it('never repeats a lesson and uses every cluster', () => {
    const all = index.clusters.flatMap((c) => c.lessons);
    expect(new Set(all).size).toBe(all.length);
    const used = new Set(index.paths.flatMap((p) => p.clusters));
    expect(index.clusters.filter((c) => !used.has(c.id)).map((c) => c.id)).toEqual([]);
  });

  it('holds everything on My path of the same role', () => {
    for (const r of index.roles) {
      const full = new Set(lessonsOf(r.id));
      expect(r.stages.flatMap((s) => s.lessons).filter((l) => !full.has(l)), r.id).toEqual([]);
    }
  });

  it('teaches what a lesson needs before the lesson', () => {
    const place = new Map(index.lessons.map((l, i) => [l.id, i]));
    for (const p of index.paths) {
      const path = lessonsOf(p.role);
      const early = path.flatMap((id, i) => content().lesson(id).needs
        // A few lessons in the curriculum point forward to each other. There, its own order decides.
        .filter((n) => path.indexOf(n) > i && place.get(n)! < place.get(id)!).map((n) => `${id} before ${n}`));
      expect(early, p.role).toEqual([]);
    }
  });

  it('becomes a level map with the owner\'s progress', () => {
    const s = setup();
    const stages = s.learning.path('agentic-ai-engineer');
    expect(stages[0]).toMatchObject({ title: 'Tools of the trade', level: 1 });
    const [first, second] = stages[0]!.levels;
    expect([first!.status, second!.status]).toEqual(['current', 'open']);
    s.learning.setKnown(first!.lesson.id, true);
    expect(s.learning.path('agentic-ai-engineer')[0]!.levels.map((l) => l.status).slice(0, 2)).toEqual(['known', 'current']);
    // My path is still the short one.
    expect(s.learning.map(s.settings.get()).flatMap((x) => x.levels)).toHaveLength(12);
  });
});

describe('questions in curriculum order', () => {
  const ordered = () => content().questionsInOrder();

  it('starts with matrices and ends with whole incidents', () => {
    expect(ordered().slice(0, 3).flatMap((q) => q.lessons)).toEqual(Array(3).fill('phases/01-math-foundations/01-linear-algebra-intuition'));
    expect(ordered().at(-1)!.topic).toBe('scenarios');
    expect(ordered()).toHaveLength(index.questions.filter((q) => q.kind !== 'daily').length);
  });

  it('never goes back to an earlier phase', () => {
    const order = [1, 0, ...Array.from({ length: 18 }, (_, i) => i + 2)];
    const phases = ordered().filter((q) => q.topic !== 'scenarios' && q.lessons.length === 1).map((q) => order.indexOf(content().lesson(q.lessons[0]!).phase));
    expect(phases).toEqual([...phases].sort((a, b) => a - b));
  });

  it('gives every maths lesson questions of its own', () => {
    for (const l of index.lessons.filter((x) => x.phase === 1)) expect(index.questions.filter((q) => q.lessons.includes(l.id)).length, l.id).toBeGreaterThanOrEqual(1);
  });
});

describe('today from the beginning to the end', () => {
  it('starts with maths, and goes on where it stopped', () => {
    const s = setup();
    const view = s.today.get();
    expect(view.items[0]).toMatchObject({ kind: 'lesson', id: 'phases/01-math-foundations/01-linear-algebra-intuition' });
    const planned = view.items.filter((i) => i.kind === 'question').map((i) => i.id);
    expect(planned).toEqual(content().questionsInOrder().filter((q) => q.level <= 3).slice(0, planned.length).map((q) => q.id));
    for (const id of planned) s.learning.answerQuestion(id, 'solid', '');
    s.goTo('2026-12-30');
    const next = s.today.get().items.filter((i) => i.kind === 'question').map((i) => i.id);
    expect(next[0]).toBe(content().questionsInOrder().filter((q) => q.level <= 3)[planned.length]!.id);
  });

  it('can follow My path instead, and changes the plan at once', () => {
    const s = setup();
    s.today.get();
    s.settings.update({ todayFollows: 'path' });
    expect(s.today.get().items[0]!.id).toBe(content().role('applied-ai-engineer').stages[0]!.lessons[0]);
    s.settings.update({ todayFollows: 'curriculum' });
    expect(s.today.get().items[0]!.id).toContain('01-math-foundations');
  });

  it('keeps finished work when a plan made by an older version is replaced', () => {
    const s = setup();
    s.settings.update({ todayFollows: 'path' });
    const lesson = s.today.get().items[0]!;
    s.today.tick(lesson.id, true);
    // Older versions did not write down what the plan follows.
    const { plan } = s.db.get<{ plan: string }>('SELECT plan FROM day_plans')!;
    s.db.run('UPDATE day_plans SET plan = ?', JSON.stringify({ ...JSON.parse(plan) as object, follows: undefined }));
    s.settings.update({ todayFollows: 'curriculum' });
    const items = s.today.get().items;
    expect(items[0]).toMatchObject({ id: lesson.id, done: true });
    expect(items[1]!.id).toContain('01-math-foundations');
  });

  const input: PlanInput = {
    day: '2026-12-29', interviewOn: null, minutesPerDay: 60, inOrder: true, lessons: [], reviews: [], daily: null,
    questions: [{ id: 'a', title: 'A', minutes: 20, level: 2 }, { id: 'b', title: 'B', minutes: 50, level: 4 }, { id: 'c', title: 'C', minutes: 10, level: 1 }],
  };
  it('does not jump over a long question, and does not drop hard ones', () => {
    expect(planDay(input).map((i) => i.id)).toEqual(['a']);
    const long = planDay({ ...input, questions: input.questions.slice(1), minutesPerDay: 30 });
    expect(long).toMatchObject([{ id: 'b', minutes: 30 }]);
    expect(forecast({ ...input, interviewOn: '2026-12-30' })).toMatchObject({ dropped: [], overMinutes: 20, shortMinutes: 20 });
  });
});
