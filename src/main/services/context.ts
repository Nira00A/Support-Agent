import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ALWAYS = /(?:)/;
const ABOUT_PROGRESS = /progress|weak|strong|strength|fix|ready|improv|study|studied|learn|path|role|week|next|focus|prepar/i;
/** Which file answers what, in the order they are packed, and the largest part of the room each may take. */
const FILES: [file: string, when: RegExp, share: number][] = [
  ['on-screen.md', ALWAYS, 0.5],
  ['plan.md', ALWAYS, 0.12],
  ['progress.md', ABOUT_PROGRESS, 0.35],
  ['interviews.md', /interview|mock|ready|readiness|junior|senior|mid-level|system design|take.?home|score/i, 0.35],
  ['mistakes.md', /mistake|wrong|weak|missed|fix|revis|forgot/i, 0.3],
  ['projects.md', /project|portfolio|milestone|build/i, 0.2],
  ['hackathons.md', /hackathon|compet|kaggle|devpost|project idea/i, 0.35],
  ['leetcode.md', /leetcode|neetcode|algorithm|coding problem/i, 0.25],
  ['applications.md', /\bjobs?\b|appl(y|ied|ication)|compan|recruiter|offer|interview with/i, 0.3],
  ['calendar.md', /calendar|schedule|deadline|week|month|when\b|event/i, 0.2],
  ['news.md', /news|article|release|announce|happened/i, 0.35],
  ['courses.md', /course|video|youtube|watch/i, 0.2],
  ['paths.md', /path|role|switch|become|career/i, 0.25],
  ['activity.md', /activity|streak|point|consisten|habit/i, 0.15],
  ['how-cobalt-works.md', /cobalt|\bapp\b|how do(es)? (i|it)|where (is|can|do)|setting/i, 0.2],
];
const COMMON = new Set('about after again also because been before being could does doing done down each explain from give have help here into just know like make mean more most much need only other over please question should show simply some such tell than that their them then there these they thing this those through understand very want were what when where which while will with without work would write your problems interview lesson'.split(' '));

export interface Matter { id: string; title: string; text: () => string }

/** For an agent that cannot read files: the parts of the app a question needs, as text. */
export function packContext({ folder, question, room, lessons, notes }: { folder: string; question: string; room: number; lessons: readonly Matter[]; notes: readonly Matter[] }): string {
  const parts: string[] = [];
  let left = room;
  const add = (name: string, text: string, most: number) => {
    const size = Math.min(Math.floor(most), left);
    if (size < 300 || !text.trim()) return;
    const cut = text.length > size ? `${text.slice(0, size)}\n[The rest is left out.]` : text;
    parts.push(`<file name="${name}">\n${cut.trim()}\n</file>`);
    left -= cut.length;
  };
  const read = (name: string) => (existsSync(join(folder, name)) ? readFileSync(join(folder, name), 'utf8') : '');
  for (const [name, when, share] of FILES) if (when.test(question)) add(name, read(name), room * share);
  const terms = [...new Set(question.toLowerCase().match(/[a-z0-9][a-z0-9+#-]{2,}/g) ?? [])].filter((w) => !COMMON.has(w));
  for (const n of best(notes, terms, (m) => `${m.title} ${m.text()}`, 3)) add(`note: ${n.title}`, n.text(), room * 0.1);
  for (const l of best(lessons, terms, (m) => m.title, 2)) add(`lesson: ${l.title}`, l.text(), room * 0.3);
  if (!ABOUT_PROGRESS.test(question)) add('progress.md', read('progress.md'), room * 0.25);
  return parts.join('\n\n');
}

function best(all: readonly Matter[], terms: readonly string[], of: (m: Matter) => string, most: number): Matter[] {
  if (terms.length === 0) return [];
  return all.map((m) => { const text = of(m).toLowerCase(); return { m, score: terms.filter((t) => text.includes(t.replace(/(ing|s)$/, ''))).length }; })
    .filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, most).map((x) => x.m);
}
