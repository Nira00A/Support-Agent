import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { daysBetween, localDay, type Day } from '../../shared/dates.ts';
import { levelOf } from '../../shared/scoring.ts';
import type { LessonMeta, PlanItem, QuestionMeta, Settings, TodayView } from '../../shared/types.ts';
import type { Activity, Clock } from './activity.ts';
import type { Applications } from './applications.ts';
import type { ContentStore } from './content.ts';
import type { Db } from './database.ts';
import type { Hackathons } from './hackathons.ts';
import type { Learning } from './learning.ts';
import { LEETCODE_MINUTES, type LeetCode } from './leetcode.ts';
import { forecast, planDay, type PlanInput } from './planner.ts';
import type { SettingsStore } from './settings.ts';

const FINISHING_MINUTES = 15;

interface StoredPlan { items: PlanItem[]; ticked: string[]; follows?: Settings['todayFollows'] }

export class Today {
  readonly #db: Db;
  readonly #content: ContentStore;
  readonly #settings: SettingsStore;
  readonly #activity: Activity;
  readonly #learning: Learning;
  readonly #applications: Applications;
  readonly #leetcode: LeetCode;
  readonly #hackathons: Hackathons;
  readonly #now: Clock;

  constructor(parts: { db: Db; content: ContentStore; settings: SettingsStore; activity: Activity; learning: Learning; applications: Applications; leetcode: LeetCode; hackathons: Hackathons; now: Clock }) {
    this.#db = parts.db;
    this.#content = parts.content;
    this.#settings = parts.settings;
    this.#activity = parts.activity;
    this.#learning = parts.learning;
    this.#applications = parts.applications;
    this.#leetcode = parts.leetcode;
    this.#hackathons = parts.hackathons;
    this.#now = parts.now;
  }

  get(): TodayView {
    const day = localDay(this.#now());
    const settings = this.#settings.get();
    const input = this.#input(day, settings);
    const plan = this.#plan(day, settings, input);
    const events = this.#activity.day(day);
    const did = (kinds: string[], ref: string) => events.some((e) => kinds.includes(e.kind) && e.ref === ref);
    const solved = new Set(this.#leetcode.solved().map((s) => s.slug));
    const { questions: _, leetcode: __, ...outlook } = forecast(input);
    return {
      day,
      daysLeft: settings.interviewOn ? daysBetween(day, settings.interviewOn) : null,
      streak: this.#activity.streak(day),
      points: events.reduce((sum, e) => sum + e.points, 0),
      items: plan.items.map((item) => ({
        ...item,
        done: item.kind === 'lesson'
          ? plan.ticked.includes(item.id) || did(['lesson-read', 'lesson-completed'], item.id)
          : item.kind === 'leetcode' ? solved.has(item.id)
            : item.kind === 'leetcode-review' ? did(['leetcode-reviewed'], item.id)
              : did(['question-answered', 'daily-question'], item.id),
      })),
      forecast: outlook,
      place: this.#place(settings),
      nextSteps: this.#applications.dueSteps(day),
      level: levelOf(this.#activity.total()),
      deadlines: this.#hackathons.deadlines(day),
    };
  }

  /** How far the whole curriculum has come, phase by phase. Null when the plan follows My path. */
  #place(settings: Settings): TodayView['place'] {
    if (settings.todayFollows === 'path') return null;
    const lessons = this.#content.curriculum();
    const open = new Set(this.#openCurriculum().map(({ lesson }) => lesson.id));
    const { phases } = this.#content.index;
    return [...new Set(lessons.map((l) => l.phase))].map((phase) => {
      const own = lessons.filter((l) => l.phase === phase);
      return { title: phases.find((p) => p.number === phase)!.title, total: own.length, done: own.filter((l) => !open.has(l.id)).length };
    });
  }

  /** Marks a lesson's share as done for today, since long lessons span several days. */
  tick(lessonId: string, done: boolean): void {
    const day = localDay(this.#now());
    const plan = this.#stored(day);
    if (!plan) return;
    const ticked = plan.ticked.filter((id) => id !== lessonId);
    this.#save(day, { ...plan, ticked: done ? [...ticked, lessonId] : ticked });
  }

  /** Builds today's plan again from the current settings. Finished work stays, and only the time left is filled. */
  replan(): void {
    const day = localDay(this.#now());
    const stored = this.#stored(day);
    if (!stored) return;
    const done = this.get().items.filter((i) => i.done);
    const kept = stored.items.filter((i) => done.some((d) => d.id === i.id));
    const finished = new Set(kept.map((i) => i.id));
    const input = this.#input(day, this.#settings.get());
    const rest = planDay({
      ...input,
      minutesToday: Math.max(0, input.minutesPerDay - kept.reduce((sum, i) => sum + i.minutes, 0)),
      lessons: input.lessons.filter((l) => !finished.has(l.id)),
      reviews: input.reviews.filter((r) => !finished.has(r.id)),
      questions: input.questions.filter((q) => !finished.has(q.id)),
      leetcode: input.leetcode && { due: input.leetcode.due.filter((p) => !finished.has(p.id)), open: input.leetcode.open.filter((p) => !finished.has(p.id)) },
      daily: input.daily && !finished.has(input.daily.id) ? input.daily : null,
    });
    this.#save(day, { ...stored, items: [...kept, ...rest], ticked: stored.ticked.filter((id) => finished.has(id)) });
  }

  isTodaysQuestion(id: string): boolean { return this.#dailyQuestion(localDay(this.#now()))?.id === id; }

  today(): Day { return localDay(this.#now()); }

  readLog(day: Day): string {
    const file = this.#logFile(day);
    return existsSync(file) ? readFileSync(file, 'utf8') : '';
  }

  #logFile(day: Day) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Invalid day.');
    return join(this.#db.dir, 'daily', `${day}.md`);
  }

  #plan(day: Day, { todayFollows: follows }: Settings, input: PlanInput): StoredPlan {
    const stored = this.#stored(day);
    if (stored) {
      if (stored.follows === follows) return stored;
      // The owner chose another order, or an older version made this plan.
      this.#save(day, { ...stored, follows });
      this.replan();
      return this.#stored(day)!;
    }
    const plan = { items: planDay(input), ticked: [], follows };
    this.#save(day, plan);
    return plan;
  }

  #stored(day: Day): StoredPlan | null {
    const row = this.#db.get<{ plan: string }>('SELECT plan FROM day_plans WHERE day = ?', day);
    return row ? JSON.parse(row.plan) as StoredPlan : null;
  }

  #save(day: Day, plan: StoredPlan) {
    this.#db.run('INSERT INTO day_plans VALUES (?, ?) ON CONFLICT (day) DO UPDATE SET plan = excluded.plan', day, JSON.stringify(plan));
  }

  #input(day: Day, settings: Settings): PlanInput {
    const all = settings.todayFollows === 'curriculum';
    const open = all ? this.#openCurriculum() : this.#learning.map(settings).flatMap((s) => s.levels).filter((l) => l.status === 'current' || l.status === 'open').map(({ lesson, stars }) => ({ lesson, read: stars.notes }));
    const spent = this.#minutesSpent(day);
    const lessons = open.map(({ lesson, read }) => ({
      id: lesson.id, title: lesson.title,
      minutes: read ? FINISHING_MINUTES : Math.max(FINISHING_MINUTES, lesson.minutes - (spent.get(lesson.id) ?? 0)),
    }));
    const brief = (id: string) => { const q = this.#content.question(id); return { id: q.id, title: q.title, minutes: q.minutes }; };
    const daily = this.#dailyQuestion(day);
    return {
      day, interviewOn: settings.interviewOn, minutesPerDay: settings.minutesPerDay, inOrder: all, lessons,
      reviews: this.#learning.dueReviews(day).map(brief),
      questions: all ? this.#openInOrder(settings) : this.#openQuestions(settings, open[0]?.lesson.id),
      leetcode: settings.leetcodeInPlan ? {
        due: this.#leetcode.due(day).map((id) => ({ id, title: this.#leetcode.title(id) })),
        open: this.#leetcode.next().map((p) => ({ id: p.slug, title: p.title, minutes: LEETCODE_MINUTES[p.difficulty], difficulty: p.difficulty })),
      } : undefined,
      daily: daily ? { id: daily.id, title: daily.title } : null,
    };
  }

  /** What is left of the whole curriculum. */
  #openCurriculum(): { lesson: LessonMeta; read: boolean }[] {
    const lessons = this.#content.curriculum();
    const progress = this.#learning.allProgress(lessons.map((l) => l.id));
    return lessons.map((lesson) => ({ lesson, ...progress.get(lesson.id)! })).filter((l) => !l.completed && !l.known);
  }

  #openInOrder(settings: Settings): QuestionMeta[] {
    const rated = this.#learning.ratings();
    return this.#content.questionsInOrder().filter((q) => !(q.id in rated) && !q.coding && q.level <= settings.maxLevel);
  }

  /** Minutes already given to each lesson on earlier days, counting only days it was ticked off. */
  #minutesSpent(before: Day): Map<string, number> {
    const spent = new Map<string, number>();
    for (const row of this.#db.all<{ plan: string }>('SELECT plan FROM day_plans WHERE day < ?', before)) {
      const { items, ticked } = JSON.parse(row.plan) as StoredPlan;
      for (const item of items) if (item.kind === 'lesson' && ticked.includes(item.id)) spent.set(item.id, (spent.get(item.id) ?? 0) + item.minutes);
    }
    return spent;
  }

  /** The current lesson's questions, then the role's, easiest first and alternating between topics. */
  #openQuestions(settings: Settings, currentLesson: string | undefined): QuestionMeta[] {
    const rated = this.#learning.ratings();
    const open = this.#content.index.questions.filter((q) => q.topic !== 'scenarios' && q.kind !== 'daily' && !q.coding && !(q.id in rated) && q.level <= settings.maxLevel);
    const first = currentLesson ? this.#content.sectionQuestions(currentLesson) : [];
    const lead = first.map((id) => open.find((q) => q.id === id)).filter((q) => q !== undefined);
    const topics = this.#content.role(settings.role).topics;
    const seen = new Map<string, number>();
    const rest = open
      .filter((q) => q.roles.includes(settings.role) && !first.includes(q.id))
      .sort((a, b) => a.level - b.level || topics.indexOf(a.topic) - topics.indexOf(b.topic))
      .map((q) => {
        const key = `${q.level}/${q.topic}`;
        const turn = seen.get(key) ?? 0;
        seen.set(key, turn + 1);
        return { q, turn };
      })
      .sort((a, b) => a.q.level - b.q.level || a.turn - b.turn || topics.indexOf(a.q.topic) - topics.indexOf(b.q.topic))
      .map(({ q }) => q);
    return [...lead, ...rest];
  }

  #dailyQuestion(day: Day): QuestionMeta | undefined {
    const saved = this.#db.get<{ question_id: string }>('SELECT question_id FROM daily_questions WHERE day = ?', day);
    const found = saved && this.#content.findQuestion(saved.question_id);
    if (found) return found;
    const all = this.#content.dailyQuestions();
    if (all.length === 0) return undefined;
    // Within one round of the full set, nothing repeats.
    const count = this.#db.get<{ n: number }>('SELECT COUNT(*) AS n FROM daily_questions')!.n;
    const thisRound = new Set(this.#db.all<{ question_id: string }>('SELECT question_id FROM daily_questions ORDER BY day DESC LIMIT ?', count % all.length).map((r) => r.question_id));
    const pool = all.filter((q) => !thisRound.has(q.id));
    const pick = pool[Math.floor(Math.random() * pool.length)] ?? all[0]!;
    this.#db.run('INSERT INTO daily_questions VALUES (?, ?) ON CONFLICT (day) DO UPDATE SET question_id = excluded.question_id', day, pick.id);
    return pick;
  }
}
