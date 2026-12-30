import { SENIORITIES, SENIORITY_LEVELS, SENIORITY_NAMES, type Readiness, type ReadinessPart, type Seniority } from '../../shared/career.ts';
import type { ContentStore } from './content.ts';
import type { Db } from './database.ts';
import type { Interviews } from './interviews.ts';
import type { Learning } from './learning.ts';
import type { Projects } from './projects.ts';
import type { TakeHomes } from './take-homes.ts';

/** What each bar is made of. Every row adds up to 100. */
const WEIGHTS: Record<Seniority, Record<'lessons' | 'questions' | 'coding' | 'mocks' | 'design' | 'proof', number>> = {
  junior: { lessons: 30, questions: 25, coding: 20, mocks: 15, design: 0, proof: 10 },
  mid: { lessons: 25, questions: 25, coding: 10, mocks: 15, design: 10, proof: 15 },
  senior: { lessons: 20, questions: 20, coding: 5, mocks: 15, design: 25, proof: 15 },
};
/** Good answers wanted in each topic of the role, and problems solved in code. */
const ANSWERS: Record<Seniority, number> = { junior: 3, mid: 4, senior: 5 };
const CODED: Record<Seniority, number> = { junior: 25, mid: 40, senior: 40 };
const PATH_LEVEL: Record<Seniority, number> = { junior: 1, mid: 2, senior: 3 };
const MOCKS = 3;
const DESIGNS = 2;
const THIN_ANSWERS = 10;
/** A take-home shows the same skill as a project on a smaller scale, so it can add up to this much. */
const TAKE_HOME = 0.3;
const WORTH = { solid: 1, shaky: 0.4, missed: 0 } as const;

/** How ready the owner is for a role at each level. All of it is counted here, and none of it is guessed. */
export class ReadinessMeter {
  readonly #s: { db: Db; content: ContentStore; learning: Learning; interviews: Interviews; projects: Projects; takeHomes: TakeHomes };
  constructor(services: { db: Db; content: ContentStore; learning: Learning; interviews: Interviews; projects: Projects; takeHomes: TakeHomes }) { this.#s = services; }

  get(roleId: string): Readiness[] {
    const { content, learning, interviews, projects, takeHomes, db } = this.#s;
    const role = content.role(roleId);
    const ratings = learning.ratings();
    const stages = learning.path(role.id);
    const rounds = interviews.list().filter((i) => i.total !== null);
    const coded = db.get<{ n: number }>("SELECT COUNT(DISTINCT kind || ref) AS n FROM events WHERE kind IN ('exercise-passed', 'leetcode-solved')")!.n;
    const project = projects.get(role.id);
    const milestones = Object.keys(project.ticks).length;
    const bestTakeHome = Math.max(0, ...takeHomes.list().map((t) => t.total ?? 0));

    return SENIORITIES.map((seniority): Readiness => {
      const weights = WEIGHTS[seniority];
      const levels = SENIORITY_LEVELS[seniority];
      const lessons = stages.filter((s) => (s.level ?? 1) <= PATH_LEVEL[seniority]).flatMap((s) => s.levels);
      const finished = lessons.filter((l) => l.status === 'done' || l.status === 'known').length;
      const open = lessons.find((l) => l.status !== 'done' && l.status !== 'known');

      const topics = role.topics.flatMap((id) => {
        const all = content.index.questions.filter((q) => q.topic === id && q.kind !== 'daily' && levels.includes(q.level) && (q.roles.length === 0 || q.roles.includes(role.id)));
        if (all.length === 0) return [];
        const want = Math.min(ANSWERS[seniority], all.length);
        return [{ title: content.topic(id)?.title ?? id, value: Math.min(1, all.reduce((n, q) => n + (ratings[q.id] ? WORTH[ratings[q.id]!] : 0), 0) / want) }];
      });
      const weakest = topics.reduce<(typeof topics)[number] | null>((low, t) => (!low || t.value < low.value ? t : low), null);
      const covered = topics.filter((t) => t.value >= 1).length;

      // A round at a higher level counts here too.
      const at = SENIORITIES.indexOf(seniority);
      const last = (kind: 'mock' | 'design', want: number) => {
        const list = rounds.filter((r) => r.kind === kind && SENIORITIES.indexOf(r.seniority) >= at && (kind === 'design' || r.round !== 'technical' || r.role === role.id)).slice(0, want);
        return { count: list.length, average: list.length ? Math.round(list.reduce((n, r) => n + r.total!, 0) / list.length) : 0, value: list.reduce((n, r) => n + r.total! / 100, 0) / want };
      };
      const mocks = last('mock', MOCKS);
      const designs = last('design', DESIGNS);
      const name = SENIORITY_NAMES[seniority].toLowerCase();
      const roundText = (r: { count: number; average: number }, want: number, what: string) => (r.count === 0 ? `No ${what} at this level yet` : `${r.average} in ${r.count === 1 ? 'one scored round' : `the last ${r.count}`}${r.count < want ? `. Full points take ${want}` : ''}`);

      const parts: ReadinessPart[] = [
        { id: 'lessons', title: 'Lessons', weight: weights.lessons, value: lessons.length ? finished / lessons.length : 0, detail: `${finished} of ${lessons.length} lessons for this level are finished`, next: open ? { text: `Finish "${open.lesson.title}"`, route: `lesson/${open.lesson.id}` } : null },
        { id: 'questions', title: 'Interview questions', weight: weights.questions, value: topics.length ? topics.reduce((n, t) => n + t.value, 0) / topics.length : 0, detail: `${covered} of ${topics.length} topics have ${ANSWERS[seniority]} good answers`, next: weakest && weakest.value < 1 ? { text: `Answer questions about ${weakest.title}`, route: 'practice' } : null },
        { id: 'coding', title: 'Coding', weight: weights.coding, value: Math.min(1, coded / CODED[seniority]), detail: `${coded} of ${CODED[seniority]} problems solved in code`, next: coded < CODED[seniority] ? { text: 'Solve the next LeetCode problem', route: 'leetcode' } : null },
        { id: 'mocks', title: 'Mock interviews', weight: weights.mocks, value: mocks.value, detail: roundText(mocks, MOCKS, 'scored mock interview'), next: mocks.value < 0.8 ? { text: `Take a ${name} mock interview`, route: 'mock' } : null },
        { id: 'design', title: 'System design', weight: weights.design, value: designs.value, detail: roundText(designs, DESIGNS, 'scored design round'), next: designs.value < 0.8 ? { text: `Do a ${name} design round`, route: 'design' } : null },
        {
          id: 'proof', title: 'Proof of work', weight: weights.proof, value: Math.min(1, milestones / project.milestones.length + (bestTakeHome / 100) * TAKE_HOME),
          detail: `${milestones} of ${project.milestones.length} project milestones${bestTakeHome ? `, and a take-home with ${bestTakeHome}` : ''}`,
          next: milestones < project.milestones.length ? { text: `Next milestone: ${project.milestones.find((m) => !project.ticks[m.id])!.title}`, route: `projects/${role.id}` } : null,
        },
      ].filter((p) => p.weight > 0);
      return { role: role.id, seniority, score: Math.round(parts.reduce((n, p) => n + p.weight * p.value, 0)), parts, thin: Object.keys(ratings).length < THIN_ANSWERS && rounds.length === 0 };
    });
  }
}
