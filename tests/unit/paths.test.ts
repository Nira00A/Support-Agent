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

  it('holds the core lessons of the same role', () => {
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
    s.settings.update({ role: 'agentic-ai-engineer' });
    expect(s.learning.map(s.settings.get())).toEqual(s.learning.path('agentic-ai-engineer'));
  });
});

describe('questions along a path', () => {
  const along = (role: string) => content().questionsAlong(lessonsOf(role), role);

  it('follows the order of the path and ends with whole incidents', () => {
    for (const { id } of index.roles) {
      const path = lessonsOf(id);
      const own = along(id).filter((q) => q.topic !== 'scenarios' && q.lessons.length === 1 && path.includes(q.lessons[0]!)).map((q) => path.indexOf(q.lessons[0]!));
      expect(own.length, id).toBeGreaterThan(80);
      expect(own, id).toEqual([...own].sort((a, b) => a - b));
      const first = along(id).findIndex((q) => q.topic === 'scenarios');
      if (first >= 0) expect(along(id).slice(first).every((q) => q.topic === 'scenarios'), id).toBe(true);
    }
  });

  it('has nothing that belongs to other paths only', () => {
    for (const { id } of index.roles) {
      const path = new Set(lessonsOf(id));
      expect(along(id).filter((q) => !q.lessons.some((l) => path.has(l)) && !q.roles.includes(id)).map((q) => q.id), id).toEqual([]);
    }
  });

  it('gives every maths lesson questions of its own', () => {
    for (const l of index.lessons.filter((x) => x.phase === 1)) expect(index.questions.filter((q) => q.lessons.includes(l.id)).length, l.id).toBeGreaterThanOrEqual(1);
  });
});

describe('today along the chosen path', () => {
  const lessons = (s: ReturnType<typeof setup>) => s.today.get().items.filter((i) => i.kind === 'lesson');

  it('changes with the role, for every role', () => {
    const s = setup();
    s.settings.update({ onboarded: true });
    const seen = index.roles.map((r) => {
      s.settings.update({ role: r.id });
      const [core, start] = lessons(s);
      expect(core, r.id).toMatchObject({ core: true, id: r.stages[0]!.lessons[0] });
      expect(lessonsOf(r.id), r.id).toContain(start!.id);
      expect(s.today.get().place.map((p) => p.title), r.id).toEqual(s.learning.path(r.id).map((x) => x.title));
      return s.today.get().items.filter((i) => i.kind !== 'daily' && i.kind !== 'leetcode').map((i) => i.id).join();
    });
    expect(new Set(seen).size).toBe(index.roles.length);
  });

  it('starts at the beginning of the path beside the core of the role', () => {
    const s = setup();
    const path = lessonsOf('applied-ai-engineer');
    expect(lessons(s).filter((l) => !l.core)[0]!.id).toBe(path[0]);
    s.learning.setKnown(path[0]!, true);
    s.today.replan();
    expect(lessons(s).filter((l) => !l.core)[0]!.id).toBe(path[1]);
  });

  it('keeps every chosen path and all progress when switching to and fro', () => {
    const s = setup();
    s.settings.update({ role: 'ai-data-engineer', onboarded: true });
    expect(s.settings.get().paths).toEqual(['ai-data-engineer']);
    const core = lessons(s).find((l) => l.core)!;
    s.learning.markRead(core.id);
    const question = s.today.get().items.find((i) => i.kind === 'question')!;
    s.learning.answerQuestion(question.id, 'solid', '');
    const before = s.learning.path('ai-data-engineer');
    s.settings.update({ role: 'agentic-ai-engineer' });
    expect(s.settings.get().paths).toEqual(['ai-data-engineer', 'agentic-ai-engineer']);
    // What was done today stays in the plan, whichever path it came from.
    expect(s.today.get().items.filter((i) => i.done).map((i) => i.id)).toEqual([core.id, question.id]);
    s.settings.update({ role: 'ai-data-engineer' });
    expect(s.settings.get().paths).toEqual(['ai-data-engineer', 'agentic-ai-engineer']);
    expect(s.learning.path('ai-data-engineer')).toEqual(before);
    s.settings.update({ paths: ['ai-data-engineer'] });
    expect(s.settings.get().paths).toEqual(['ai-data-engineer']);
  });

  it('replaces a plan made by an older version and keeps its finished work', () => {
    const s = setup();
    const lesson = lessons(s)[0]!;
    s.today.tick(lesson.id, true);
    const { plan } = s.db.get<{ plan: string }>('SELECT plan FROM day_plans')!;
    const other = { kind: 'lesson', id: 'phases/18-ethics-safety-alignment/01-instruction-following-alignment-signal', title: 'Old', minutes: 20 };
    const old = JSON.parse(plan) as { items: object[] };
    s.db.run('UPDATE day_plans SET plan = ?', JSON.stringify({ ...old, items: [old.items[0], other], follows: 'curriculum' }));
    expect(lessons(s)[0]).toMatchObject({ id: lesson.id, done: true });
    expect(lessons(s).map((l) => l.id)).not.toContain(other.id);
  });

  const input: PlanInput = {
    day: '2026-12-29', interviewOn: null, minutesPerDay: 60, inOrder: true, lessons: [], reviews: [], daily: null,
    questions: [{ id: 'a', title: 'A', minutes: 20, level: 2 }, { id: 'b', title: 'B', minutes: 50, level: 4 }, { id: 'c', title: 'C', minutes: 10, level: 1 }],
  };
  it('takes turns between the two kinds of lesson when a day is short', () => {
    const two = { ...input, questions: [], minutesPerDay: 20, lessons: [{ id: 'c', title: 'C', minutes: 60 }, { id: 's', title: 'S', minutes: 60 }], core: new Set(['c']) };
    expect(['2026-12-29', '2026-12-30'].map((day) => planDay({ ...two, day }).map((i) => i.id)).sort()).toEqual([['c'], ['s']]);
    expect(planDay({ ...two, minutesPerDay: 60 })).toMatchObject([{ id: 'c', minutes: 30, core: true }, { id: 's', minutes: 30 }]);
  });
  it('does not jump over a long question, and does not drop hard ones', () => {
    expect(planDay(input).map((i) => i.id)).toEqual(['a']);
    const long = planDay({ ...input, questions: input.questions.slice(1), minutesPerDay: 30 });
    expect(long).toMatchObject([{ id: 'b', minutes: 30 }]);
    expect(forecast({ ...input, interviewOn: '2026-12-30' })).toMatchObject({ dropped: [], overMinutes: 20, shortMinutes: 20 });
  });
});
