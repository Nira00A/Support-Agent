/**
 * Turns a pinned commit of rohitg00/ai-engineering-from-scratch into the
 * read-only content pack in resources/content. Anything unexpected in the
 * source stops the build, so a lesson can never disappear unnoticed.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { SECTION_QUESTIONS } from '../src/shared/scoring.ts';
import { escapePrices } from './prices.ts';
import type { ProjectPlan } from '../src/shared/career.ts';
import type {
  AnswerPart, Cluster, ContentIndex, ExerciseMeta, Level, LessonMeta, Phase, PlacementArea, Question, QuizQuestion, Role, RolePath, Topic,
} from '../src/shared/types.ts';

const COMMIT = '9aea51d1da44431424bd1198e59ce25a63db3a5a';
const REPO = 'https://github.com/rohitg00/ai-engineering-from-scratch';
/** Such as "Phase 11 · 06", "Phase 5 · 01-03 and 07" or "Lesson 03.05". */
const NEEDS = [
  /Phase\s+(\d+)\s*(?:[·,:/]|Track \w+)?\s*(?:[Ll]essons?)?\s*(\d+)(?:\s*[-–]\s*(\d+))?((?:\s*(?:,|and|\+|&)\s*(?:[Ll]esson )?\d+\b(?!\s*[·]))*)/g,
  /[Ll]esson\s+(\d+)\.(\d+)()()/g,
];
const DEV_TOPIC: Topic = {
  id: 'software-development', title: 'Software development', group: 'foundations',
  summary: 'Databases, APIs, concurrency, testing, debugging and the other skills every engineering round assumes.',
};

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, '.cache', 'curriculum');
const out = join(root, 'resources', 'content');
const own = join(root, 'content');

const read = (...parts: string[]) => readFileSync(join(src, ...parts), 'utf8').replaceAll('\r\n', '\n');
const readOwn = <T>(name: string): T => JSON.parse(readFileSync(join(own, name), 'utf8')) as T;
const dirs = (...parts: string[]) => readdirSync(join(src, ...parts), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
const fail = (message: string): never => { throw new Error(message); };

function fetchSource() {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: src, stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim();
  if (existsSync(join(src, '.git')) && git('rev-parse', 'HEAD') === COMMIT) return;
  rmSync(src, { recursive: true, force: true });
  mkdirSync(src, { recursive: true });
  git('init', '-q');
  git('config', 'core.longpaths', 'true');
  git('config', 'core.autocrlf', 'false');
  git('remote', 'add', 'origin', REPO);
  git('sparse-checkout', 'set', '--no-cone',
    '/LICENSE', '/phases/*/*/docs/en.md', '/phases/*/*/quiz.json', '/phases/*/*/assets/*',
    '/interviews/', '/practice/', '/learning-paths/*.json', '/site/*figures*.js', '/site/build.js');
  git('fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', COMMIT);
  git('checkout', '-q', 'FETCH_HEAD');
}

// ---------- Links ----------

/** Points a relative link at the app (lessons, images) or at the pinned source on GitHub. */
function rewriteLinks(markdown: string, fileDir: string, lessonIds: ReadonlySet<string>): string {
  return markdown
    .split(/(^```[\s\S]*?^```\s*$)/m)
    .map((part, i) => (i % 2 ? part : escapePrices(part).replace(/(!?)\[((?:[^\]\\]|\\.)*)\]\(([^)\s]+)\)/g, (whole, bang: string, label: string, url: string) => {
      if (/^([a-z]+:|#)/i.test(url)) return whole;
      const [path = '', hash] = url.split('#');
      const target = posix.normalize(posix.join(fileDir, path)).replace(/\/$/, '');
      if (bang) return `![${label}](cobalt://content/assets/${target})`;
      const lesson = target.match(/^phases\/[^/]+\/[^/]+/)?.[0];
      if (lesson && lessonIds.has(lesson) && /^(\/docs(\/en\.md)?)?$/.test(target.slice(lesson.length))) return `[${label}](#/lesson/${lesson})`;
      return `[${label}](${REPO}/blob/${COMMIT}/${target}${hash ? `#${hash}` : ''})`;
    })))
    .join('');
}

// ---------- Lessons ----------

function lessonIds(): string[] {
  return dirs('phases').flatMap((phase) => dirs('phases', phase)
    .filter((lesson) => existsSync(join(src, 'phases', phase, lesson, 'docs', 'en.md')))
    .map((lesson) => `phases/${phase}/${lesson}`));
}

function minutesOf(text: string, id: string): number {
  const m = text.match(/^\*\*Time:\*\*\s*~?\s*([\d.]+)(?:\s*[-–]\s*([\d.]+))?\s*(\w+)/m) ?? fail(`${id}: no reading time`);
  const value = m[2] ? (Number(m[1]) + Number(m[2])) / 2 : Number(m[1]);
  return Math.round(m[3]!.toLowerCase().startsWith('h') ? value * 60 : value);
}

function readQuiz(id: string): QuizQuestion[] | null {
  if (!existsSync(join(src, id, 'quiz.json'))) return null;
  const raw: unknown = JSON.parse(read(id, 'quiz.json'));
  const list = Array.isArray(raw) ? raw : (raw as { questions?: unknown }).questions;
  if (!Array.isArray(list) || list.length === 0) return fail(`${id}: unknown quiz shape`);
  return list.map((q: QuizQuestion, i) => {
    const ok = typeof q.question === 'string' && Array.isArray(q.options) && q.options.length > 1
      && Number.isInteger(q.correct) && q.correct >= 0 && q.correct < q.options.length;
    if (!ok) fail(`${id}: quiz question ${i + 1} is malformed`);
    return { question: q.question, options: q.options.map(String), correct: q.correct, explanation: q.explanation ?? '' };
  });
}

/** The lessons named on the "Prerequisites" line. Ones that do not exist are left out. */
function needsOf(text: string, id: string, byNumber: ReadonlyMap<string, string>): string[] {
  const line = text.match(/^\*\*Prerequisites:\*\*(.*)$/m)?.[1] ?? '';
  const found = new Set<string>();
  for (const pattern of NEEDS) {
    for (const [, phase, first, last, more] of line.matchAll(pattern)) {
      const numbers = (more ?? '').match(/\d+/g)?.map(Number) ?? [];
      for (let n = Number(first); n <= Number(last || first); n++) numbers.push(n);
      for (const n of numbers) { const lesson = byNumber.get(`${Number(phase)}/${n}`); if (lesson && lesson !== id) found.add(lesson); }
    }
  }
  return [...found];
}

function buildLessons(ids: string[], phases: Phase[], topicOf: (phase: number, lesson: number) => string, exercises: ExerciseMeta[]) {
  const idSet = new Set(ids);
  const byNumber = new Map(ids.map((id) => { const [, phase = '', lesson = ''] = id.split('/'); return [`${Number(phase.slice(0, 2))}/${Number(lesson.match(/^\d+/)?.[0])}`, id]; }));
  const quizzes: Record<string, QuizQuestion[]> = {};
  const figures = new Set<string>();
  const lessons = ids.map((id): LessonMeta => {
    const text = read(id, 'docs', 'en.md');
    const [, phaseDir = '', lessonDir = ''] = id.split('/');
    const phase = Number(phaseDir.slice(0, 2));
    const number = Number(lessonDir.match(/^\d+/)?.[0]);
    if (!phases.some((p) => p.number === phase)) fail(`${id}: unknown phase`);
    const title = text.match(/^# (.+)$/m)?.[1]?.trim() ?? fail(`${id}: no title`);
    const summary = text.match(/^(> .+(?:\n> .+)*)/m)?.[1]?.replace(/^> ?/gm, '').replace(/\s+/g, ' ').trim() ?? '';
    const quiz = readQuiz(id);
    if (quiz) quizzes[id] = quiz;
    for (const m of text.matchAll(/^```figure\n([\w-]+)/gm)) figures.add(m[1]!);
    const body = text
      .replace(/^# .+\n/m, '')
      .replace(/^> .+(?:\n> .+)*\n/m, '')
      .replace(/^\*\*(Type|Languages?|Time):\*\*.*\n/gm, '')
      // Keep "Prerequisites" and "Related" on lines of their own.
      .replace(/^(\*\*[^*\n]+:\*\*.*[^\s\\])(?=\n\*\*[^*\n]+:\*\*)/gm, '$1\\')
      .trim();
    const target = join(out, 'lessons', `${id.slice(7).replace('/', '__')}.md`);
    writeFileSync(target, rewriteLinks(body, `${id}/docs`, idSet));
    if (existsSync(join(src, id, 'assets'))) cpSync(join(src, id, 'assets'), join(out, 'assets', id, 'assets'), { recursive: true });
    return {
      id, phase, number, title, summary: escapePrices(summary), minutes: minutesOf(text, id), topic: topicOf(phase, number), hasQuiz: quiz !== null,
      exercises: exercises.filter((e) => e.lesson === id).map((e) => e.id),
      needs: needsOf(text, id, byNumber),
    };
  });
  return { lessons, quizzes, figures };
}

// ---------- Interview questions ----------

function splitFrontMatter(text: string, name: string): { meta: Record<string, unknown>; body: string } {
  const m = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? fail(`${name}: no front matter`);
  return { meta: parseYaml(m[1]!) as Record<string, unknown>, body: m[2]!.trim() };
}

function splitSections(body: string): { intro: string; parts: AnswerPart[] } {
  const [intro = '', ...rest] = body.split(/^## /m);
  return {
    intro: intro.trim(),
    parts: rest.map((part) => {
      const end = part.indexOf('\n');
      return { title: part.slice(0, end).trim(), body: part.slice(end + 1).trim() };
    }),
  };
}

function toQuestion(file: string, id: string, topic: string, ids: ReadonlySet<string>): Question {
  const { meta, body } = splitFrontMatter(read(file), file);
  const { intro, parts } = splitSections(rewriteLinks(body, posix.dirname(file), ids));
  const level = Number(meta['level']);
  if (level < 1 || level > 4) fail(`${file}: level ${level}`);
  const list = (key: string) => ((meta[key] as string[] | undefined) ?? []).map(String);
  // Incidents show the situation, the evidence and the questions first. The rest is the answer.
  const shown = new Set(['Situation', 'Evidence', 'Questions']);
  const evidenceDir = join(dirname(file), 'evidence');
  const evidence = existsSync(join(src, evidenceDir))
    ? readdirSync(join(src, evidenceDir)).sort().map((name) => `**${name}**\n\n\`\`\`text\n${read(evidenceDir, name).trimEnd()}\n\`\`\``).join('\n\n')
    : '';
  const prompt = [
    intro,
    ...parts.filter((p) => shown.has(p.title)).map((p) => (p.title === 'Evidence' ? `### Evidence\n\n${evidence}` : `### ${p.title}\n\n${p.body}`)),
  ].filter(Boolean).join('\n\n');
  const answer = parts.filter((p) => !shown.has(p.title));
  if (!prompt || answer.length === 0) fail(`${file}: missing prompt or answer`);
  return {
    id, origin: 'curriculum', title: String(meta['title']), topic, kind: String(meta['kind']), level: level as Level, minutes: Number(meta['minutes']) || 10,
    roles: list('roles'), tags: list('tags'), lessons: list('lessons').filter((l) => ids.has(l)), prompt, answer,
  };
}

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60).replace(/-$/, '');

/**
 * Questions written for Cobalt, in content/questions. A file holds `# lesson id` headings, and under
 * each one questions that start with `## title | kind | level | minutes`.
 */
function buildOwnQuestions(lessons: LessonMeta[], roles: Role[], files: (name: string) => boolean): Question[] {
  const byId = new Map(lessons.map((l) => [l.id, l]));
  const parts: Record<string, string> = { Answer: 'Answer', 'Follow-ups': 'Follow-ups', 'Common wrong answers': 'Common wrong answers' };
  return readdirSync(join(own, 'questions')).filter((f) => f.endsWith('.md') && files(f)).sort().flatMap((file) => {
    const text = readFileSync(join(own, 'questions', file), 'utf8').replaceAll('\r\n', '\n');
    return text.split(/^# (?=phases\/)/m).slice(1).flatMap((section) => {
      const id = section.slice(0, section.indexOf('\n')).trim();
      const lesson = byId.get(id) ?? fail(`${file}: unknown lesson ${id}`);
      return section.split(/^## /m).slice(1).map((block): Question => {
        const [title = '', kind = '', level = '', minutes = ''] = block.slice(0, block.indexOf('\n')).split('|').map((s) => s.trim());
        const [prompt = '', ...rest] = block.slice(block.indexOf('\n') + 1).split(/^### /m);
        const answer = rest.map((r) => ({ title: parts[r.slice(0, r.indexOf('\n')).trim()] ?? fail(`${file}: ${title}: unknown part`), body: escapePrices(r.slice(r.indexOf('\n') + 1).trim()) }));
        const ok = title && prompt.trim() && answer.length === 3 && ['concept', 'design', 'debug', 'tradeoff', 'estimate'].includes(kind) && Number(level) >= 1 && Number(level) <= 4 && Number(minutes) > 0;
        if (!ok) fail(`${file}: "${title}" is incomplete`);
        return {
          id: `cobalt/${slug(title)}`, origin: 'cobalt', title: escapePrices(title), topic: lesson.topic, kind, level: Number(level) as Level, minutes: Number(minutes),
          roles: roles.filter((r) => r.stages.some((s) => s.lessons.includes(id))).map((r) => r.id), tags: [], lessons: [id], prompt: escapePrices(prompt.trim()), answer,
        };
      });
    });
  });
}

interface DailySource { topic: string; q: string; a: string; level?: Level }

function buildQuestions(ids: ReadonlySet<string>): Question[] {
  const bank = dirs('interviews', 'questions').flatMap((topic) => readdirSync(join(src, 'interviews', 'questions', topic))
    .filter((f) => f.endsWith('.md') && f !== 'README.md').sort()
    .map((f) => toQuestion(`interviews/questions/${topic}/${f}`, `${topic}/${basename(f, '.md')}`, topic, ids)));
  const incidents = dirs('interviews', 'scenarios')
    .map((dir) => toQuestion(`interviews/scenarios/${dir}/README.md`, `scenarios/${dir}`, 'scenarios', ids));
  const daily = readOwn<DailySource[]>('daily-questions.json').map((d): Question => ({
    id: `software-development/${slug(d.q)}`, origin: 'cobalt', title: d.q, topic: DEV_TOPIC.id, kind: 'daily', level: d.level ?? 2, minutes: 5,
    roles: [], tags: [d.topic], lessons: [], prompt: d.q, answer: [{ title: 'Answer', body: d.a }],
  }));
  return [...bank, ...incidents, ...daily];
}

/** Linked questions first, then the closest ones from the lesson's topic, preferring ones used least so far. */
function buildSections(lessons: LessonMeta[], questions: Question[]): Record<string, string[]> {
  const common = new Set(['and', 'the', 'for', 'from', 'with', 'how', 'you', 'what', 'why', 'when', 'your', 'one', 'two', 'scratch', 'deep', 'dive', 'use', 'using', 'models', 'model', 'building']);
  const words = (text: string) => new Set((text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).map((w) => w.replace(/s$/, '')).filter((w) => !common.has(w)));
  const bodies = new Map(questions.map((q) => [q.id, words(`${q.prompt} ${q.answer.map((p) => p.body).join(' ')}`)]));
  const uses = new Map<string, number>();
  const sections: Record<string, string[]> = {};
  for (const lesson of lessons) {
    const chosen = questions.filter((q) => q.lessons.includes(lesson.id) && q.topic !== 'scenarios').sort((a, b) => a.level - b.level).map((q) => q.id).slice(0, SECTION_QUESTIONS);
    const wanted = words(`${lesson.title} ${lesson.id.split('/')[2]}`);
    const score = (q: Question) => {
      const heading = words(`${q.title} ${q.tags.join(' ')}`);
      let total = -(uses.get(q.id) ?? 0) - q.level * 0.1;
      for (const word of wanted) total += heading.has(word) ? 3 : bodies.get(q.id)!.has(word) ? 1.5 : 0;
      return total;
    };
    const rest = questions.filter((q) => q.topic === lesson.topic && !chosen.includes(q.id)).sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id));
    chosen.push(...rest.slice(0, SECTION_QUESTIONS - chosen.length).map((q) => q.id));
    if (chosen.length < SECTION_QUESTIONS) fail(`${lesson.id}: only ${chosen.length} interview questions`);
    for (const id of chosen) uses.set(id, (uses.get(id) ?? 0) + 1);
    sections[lesson.id] = chosen;
  }
  return sections;
}

// ---------- Roles, topics, exercises, figures ----------

function buildTopics(): Topic[] {
  const { cards } = parseYaml(read('interviews', 'topics.yaml')) as { cards: Topic[] };
  return [...cards.map(({ id, title, group, summary }) => ({ id, title, group, summary })), DEV_TOPIC];
}

function buildRoles(ids: ReadonlySet<string>): Role[] {
  const roles = parseYaml(read('interviews', 'roles.yaml')) as { id: string; path?: string; cards: string[] }[] | { roles: { id: string; path?: string; cards: string[] }[] };
  const names: Record<string, string> = {
    'applied-ai-engineer': 'Applied AI engineer', 'agentic-ai-engineer': 'Agentic AI engineer',
    'ai-evaluation-reliability-engineer': 'AI evaluation and reliability engineer', 'ai-data-engineer': 'AI data engineer',
    'forward-deployed-ai-engineer': 'Forward deployed AI engineer', 'ai-developer-relations-engineer': 'AI developer relations engineer',
  };
  return (Array.isArray(roles) ? roles : roles.roles).filter((r) => r.path).map((r) => {
    const path = JSON.parse(read(r.path!)) as { summary: string; stages: { title: string; outcome: string; lessonPaths: string[] }[] };
    const stages = path.stages.map((s) => ({ title: s.title, outcome: s.outcome, lessons: s.lessonPaths }));
    for (const id of stages.flatMap((s) => s.lessons)) if (!ids.has(id)) fail(`${r.id}: unknown lesson ${id}`);
    return { id: r.id, title: names[r.id] ?? fail(`No display name for role ${r.id}`), summary: path.summary, topics: r.cards, stages };
  });
}

/** The full path of every role, from the shared clusters in content/paths.json. */
function buildPaths(lessons: readonly LessonMeta[], roles: readonly Role[]): { clusters: Cluster[]; paths: RolePath[] } {
  const byNumber = new Map(lessons.map((l) => [`${l.phase}/${l.number}`, l.id]));
  const own = readOwn<{ clusters: Cluster[]; paths: RolePath[] }>('paths.json');
  const clusters = own.clusters.map((c) => ({ ...c, lessons: c.lessons.map((n) => byNumber.get(n) ?? fail(`Cluster ${c.id}: no lesson ${n}`)) }));
  const known = new Set(clusters.map((c) => c.id));
  for (const p of own.paths) for (const c of p.clusters) if (!known.has(c)) fail(`Path ${p.role}: no cluster ${c}`);
  for (const r of roles) if (!own.paths.some((p) => p.role === r.id)) fail(`No path for ${r.id}`);
  return { clusters, paths: roles.map((r) => own.paths.find((p) => p.role === r.id)!) };
}

function buildExercises(lessonIds: ReadonlySet<string>): ExerciseMeta[] {
  return dirs('practice').filter((d) => !d.startsWith('_')).map((id) => {
    const meta = JSON.parse(read('practice', id, 'meta.json')) as ExerciseMeta;
    cpSync(join(src, 'practice', id), join(out, 'exercises', id), { recursive: true, filter: (p) => basename(p) !== 'mutants' });
    for (const name of ['problem.md', 'hints.md', 'notes.md']) {
      const file = join(out, 'exercises', id, name);
      if (existsSync(file)) writeFileSync(file, rewriteLinks(readFileSync(file, 'utf8'), `practice/${id}`, lessonIds));
    }
    return { id, title: meta.title, summary: meta.summary, difficulty: meta.difficulty, minutes: meta.minutes, lesson: meta.lesson };
  });
}

function buildFigures(used: ReadonlySet<string>) {
  const target = join(out, 'figures');
  mkdirSync(target, { recursive: true });
  const listed = [...(read('site', 'build.js').match(/const FIGURE_PROVIDER_ORDER = \[([\s\S]*?)\];/)?.[1] ?? '').matchAll(/'([^']+\.js)'/g)].map((m) => m[1]!);
  if (listed.length === 0) fail('Figure order not found');
  const files = readdirSync(join(src, 'site')).filter((f) => /^figures.*\.js$/.test(f)).sort();
  const order = [...listed.filter((f) => files.includes(f)), ...files.filter((f) => !listed.includes(f))];
  const sources = new Map(order.map((f) => [f, read('site', f)]));
  const base = read('site', 'lesson-figures.js');
  const providers: Record<string, string[]> = {};
  for (const id of used) {
    const quoted = new RegExp(`['"]${id}['"]`);
    const found = order.filter((f) => quoted.test(sources.get(f)!));
    if (found.length) providers[id] = found;
    else if (!quoted.test(base)) fail(`Figure ${id} has no script`);
  }
  const needed = new Set(Object.values(providers).flat());
  for (const file of needed) writeFileSync(join(target, file), sources.get(file)!);
  writeFileSync(join(target, 'lesson-figures.js'), base);
  writeFileSync(join(target, 'figure-manifest.js'),
    `window.AIFS_FIGURE_PROVIDER_ORDER=${JSON.stringify(order.filter((f) => needed.has(f)))};\nwindow.AIFS_FIGURE_PROVIDERS=${JSON.stringify(providers)};\n`);
}

// ---------- Build ----------

fetchSource();
rmSync(out, { recursive: true, force: true });
for (const dir of ['lessons', 'exercises', 'harness']) mkdirSync(join(out, dir), { recursive: true });

const phaseDefaults = readOwn<(Phase & { topic: string })[]>('phases.json');
const overrides = readOwn<Record<string, Record<string, number[]>>>('topic-map.json');
const topics = buildTopics();
const topicIds = new Set(topics.map((t) => t.id));
const topicOf = (phase: number, lesson: number) => {
  const special = Object.entries(overrides[phase] ?? {}).find(([, numbers]) => numbers.includes(lesson))?.[0];
  const topic = special ?? phaseDefaults.find((p) => p.number === phase)!.topic;
  return topicIds.has(topic) ? topic : fail(`Unknown topic ${topic}`);
};

const ids = lessonIds();
const idSet = new Set(ids);
const exercises = buildExercises(new Set(ids));
const { lessons, quizzes, figures } = buildLessons(ids, phaseDefaults, topicOf, exercises);
const roles = buildRoles(idSet);
const bundled = buildQuestions(idSet);
const release2 = [...bundled, ...buildOwnQuestions(lessons, roles, (f) => f !== 'mathematics.md')];
const questions = [...release2, ...buildOwnQuestions(lessons, roles, (f) => f === 'mathematics.md')];
const sections = buildSections(lessons, questions);
// Older releases chose from fewer questions. Answers given to those still count towards a lesson's star.
const older = [bundled, release2].map((list) => buildSections(lessons, list));
const earlier = Object.fromEntries(lessons.map(({ id }) => [id, [...new Set(older.flatMap((s) => s[id]!))].filter((q) => !sections[id]!.includes(q))] as const).filter(([, list]) => list.length > 0));
if (new Set(questions.map((q) => q.id)).size !== questions.length) fail('Two questions share an id');
const projects = readOwn<ProjectPlan[]>('projects.json');
for (const id of projects.flatMap((p) => [...p.lessons, ...p.milestones.flatMap((m) => m.lessons)])) if (!idSet.has(id)) fail(`Projects: unknown lesson ${id}`);
const placement = readOwn<PlacementArea[]>('placement.json');
for (const id of placement.flatMap((a) => [...a.quizzes, ...a.lessons])) if (!idSet.has(id)) fail(`Placement: unknown lesson ${id}`);
for (const id of placement.flatMap((a) => a.quizzes)) if (!quizzes[id]) fail(`Placement: ${id} has no quiz`);

buildFigures(figures);
cpSync(join(src, 'practice', '_harness', 'practice_check.py'), join(out, 'harness', 'practice_check.py'));
cpSync(join(src, 'LICENSE'), join(out, 'LICENSE'));
cpSync(join(own, 'leetcode.json'), join(out, 'leetcode.json'));

const index: ContentIndex = {
  commit: COMMIT, source: REPO, phases: phaseDefaults.map(({ number, title }) => ({ number, title })), lessons, roles, ...buildPaths(lessons, roles), topics,
  questions: questions.map(({ prompt: _p, answer: _a, ...meta }) => meta), sections, earlier, exercises, placement, projects,
};
writeFileSync(join(out, 'index.json'), JSON.stringify(index));
writeFileSync(join(out, 'quizzes.json'), JSON.stringify(quizzes));
writeFileSync(join(out, 'questions.json'), JSON.stringify(Object.fromEntries(questions.map((q) => [q.id, { prompt: q.prompt, answer: q.answer }]))));
console.log(`${lessons.length} lessons, ${Object.keys(quizzes).length} quizzes, ${questions.length} questions, ${exercises.length} exercises, ${figures.size} figures, ${index.roles.length} roles`);
