import { content } from './lib.ts';
import { CHOOSE, readPath } from './panes.ts';

/** Every section of the app and the pages in it. The bar, the strip below it, search and the back button all read this. */
export interface Page { label: string; path: string; about: string }
export interface Section { label: string; path: string; owns: string[]; pages?: Page[] }

export const SECTIONS: Section[] = [
  { label: 'Today', path: 'today', owns: ['today'] },
  { label: 'Learn', path: 'roadmap', owns: ['roadmap', 'lesson', 'courses', 'course', 'video', 'my-hackathons', 'notes', 'note', 'pad', 'news', 'article'], pages: [
    { label: 'Roadmap', path: 'roadmap', about: 'Your path, lesson by lesson' },
    { label: 'Courses', path: 'courses', about: 'YouTube playlists with notes' },
    { label: 'My hackathons', path: 'my-hackathons', about: 'The ones you starred' },
    { label: 'Notes', path: 'notes', about: 'Linked notes and their graph' },
    { label: 'News', path: 'news', about: 'AI news, every 24 hours' },
  ] },
  { label: 'My maps', path: 'maps', owns: ['maps', 'map'] },
  { label: 'Practice', path: 'practice', owns: ['practice', 'question', 'exercise', 'leetcode', 'mistakes'], pages: [
    { label: 'Questions', path: 'practice', about: 'Everything you may be asked' },
    { label: 'LeetCode', path: 'leetcode', about: 'NeetCode 150 and what comes next' },
    { label: 'Exercises', path: 'practice/exercises', about: 'Code in your own editor' },
    { label: 'Reviews', path: 'practice/reviews', about: 'What is due again today' },
    { label: 'Starred and mistakes', path: 'mistakes', about: 'What to do again, in one place' },
  ] },
  { label: 'Interview', path: 'mock', owns: ['mock', 'interview', 'design', 'take-homes', 'readiness', 'companies'], pages: [
    { label: 'Mock interviews', path: 'mock', about: 'Timed, with follow-ups and a score' },
    { label: 'System design', path: 'design', about: 'One problem and a drawing board' },
    { label: 'Take-homes', path: 'take-homes', about: 'Against the clock in your editor' },
    { label: 'Readiness', path: 'readiness', about: 'Junior, mid-level or senior?' },
    { label: 'Company plans', path: 'companies', about: 'From a job description, day by day' },
  ] },
  { label: 'Compete', path: 'hackathons', owns: ['hackathons', 'calendar'], pages: [
    { label: 'Hackathons', path: 'hackathons', about: 'Open now, with ideas for you' },
    { label: 'Calendar', path: 'calendar', about: 'Everything with a date' },
  ] },
  { label: 'Jobs', path: 'jobs', owns: ['jobs', 'resumes', 'posts'], pages: [
    { label: 'Applications', path: 'jobs', about: 'What you sent, by site' },
    { label: 'Resume match', path: 'resumes', about: 'What it says, and jobs that fit it' },
    { label: 'LinkedIn posts', path: 'posts', about: 'Share what you learned' },
  ] },
  { label: 'Settings', path: 'settings', owns: ['settings'] },
];

/** For the sections that are one page. */
const ABOUT: Record<string, string> = { today: 'What to do next', maps: 'Roadmaps you draw yourself', settings: 'Agents, apps and your data' };

/** The main page above each deeper one, for a back button with no history behind it. */
export const PARENTS: Record<string, string> = {
  lesson: 'roadmap', course: 'courses', courses: 'courses', video: 'courses', map: 'maps', question: 'practice', exercise: 'practice/exercises', leetcode: 'leetcode', hackathons: 'hackathons', article: 'news',
  'take-homes': 'take-homes', companies: 'companies', interview: 'mock', pad: 'notes', choose: 'today',
};

export const addressOf = (screen: string, id: string) => (id && ['practice', 'settings'].includes(screen) ? `${screen}/${id}` : screen);

// ---------- Names, and what goes well together ----------

/** The note of one lesson, question or anything else, on a screen of its own. The name is needed to make a note that is not there yet. */
export const padPath = (item: string, title: string) => `pad/${encodeURIComponent(`${item}?${title}`)}`;
export function readPad(id: string): { item: string; title: string } {
  const at = id.indexOf('?');
  return at < 0 ? { item: id, title: 'Note' } : { item: id.slice(0, at), title: id.slice(at + 1) };
}

const PLAIN: Record<string, string> = { course: 'Course', video: 'Video', map: 'Map', article: 'Article', interview: 'Interview round', note: 'Note', hackathons: 'Hackathon', companies: 'Company plan', 'take-homes': 'Take-home', leetcode: 'LeetCode problem', courses: 'Course' };
/** What to call a page before it has loaded. */
export function titleOf(path: string): string {
  const { screen, id } = readPath(path);
  if (screen === CHOOSE) return 'New screen';
  if (screen === 'pad') return `Note: ${readPad(id).title}`;
  const { lessons, questions, index } = content();
  const own = screen === 'lesson' ? lessons.get(id)?.title : screen === 'question' ? questions.get(id)?.title : screen === 'exercise' ? index.exercises.find((e) => e.id === id)?.title : undefined;
  if (own) return own.replaceAll('`', '');
  const here = addressOf(screen, id);
  if (id && here === screen && PLAIN[screen]) return PLAIN[screen];
  return PAGES.find((p) => p.path === here)?.label ?? SECTIONS.find((s) => s.owns.includes(screen))?.label ?? 'Page';
}

/** Every main page, with the section it is in. */
export const PAGES: (Page & { section: string })[] = SECTIONS.flatMap((s) => (s.pages ?? [{ label: s.label, path: s.path, about: ABOUT[s.path] ?? '' }]).map((p) => ({ ...p, section: s.label })));

/** Pages that help with each other. */
const WITH: Record<string, string[]> = {
  today: ['roadmap', 'calendar', 'mistakes'], roadmap: ['today', 'courses', 'calendar'], lesson: ['practice', 'courses', 'roadmap'], courses: ['notes', 'roadmap', 'practice'], course: ['notes', 'roadmap', 'practice'], notes: ['roadmap', 'courses', 'news'], note: ['roadmap', 'courses', 'news'], pad: ['roadmap', 'practice', 'notes'],
  news: ['notes', 'posts', 'mock'], article: ['notes', 'posts', 'mock'], maps: ['roadmap', 'notes', 'courses'], map: ['roadmap', 'notes', 'courses'], 'my-hackathons': ['calendar', 'hackathons', 'notes'],
  practice: ['mistakes', 'roadmap', 'notes'], question: ['mistakes', 'practice', 'notes'], exercise: ['practice/exercises', 'notes', 'mistakes'], leetcode: ['mistakes', 'notes', 'practice/exercises'], mistakes: ['practice', 'notes', 'roadmap'],
  mock: ['readiness', 'companies', 'mistakes'], interview: ['notes', 'mistakes', 'readiness'], design: ['maps', 'notes', 'practice/design'], 'take-homes': ['calendar', 'notes', 'practice/exercises'], readiness: ['mistakes', 'mock', 'roadmap'], companies: ['resumes', 'mock', 'calendar'],
  hackathons: ['calendar', 'notes', 'my-hackathons'], calendar: ['today', 'hackathons', 'jobs'], jobs: ['resumes', 'calendar', 'companies'], resumes: ['jobs', 'posts', 'companies'], posts: ['news', 'resumes', 'notes'], settings: ['today', 'roadmap', 'practice'],
};

/** Three or four pages for an empty screen, chosen by what is open beside it. */
export function goesWith(open: readonly string[]): (Page & { section: string })[] {
  const found: (Page & { section: string })[] = [];
  const take = (page: (Page & { section: string }) | undefined) => { if (page && !open.includes(page.path) && !found.some((f) => f.path === page.path)) found.push(page); };
  for (const path of open) {
    const { screen, id } = readPath(path);
    const { lessons, questions } = content();
    if (['lesson', 'question', 'exercise'].includes(screen) && !open.some((o) => readPath(o).screen === 'pad')) take({ label: 'Its note', path: padPath(`${screen}/${id}`, titleOf(path)), about: 'Write while you read', section: titleOf(path) });
    const next = screen === 'lesson' ? lessons.get(id)?.exercises[0] : undefined;
    if (next) take({ label: titleOf(`exercise/${next}`), path: `exercise/${next}`, about: 'An exercise for this lesson', section: 'Exercise' });
    const taught = screen === 'question' ? questions.get(id)?.lessons[0] : undefined;
    if (taught) take({ label: titleOf(`lesson/${taught}`), path: `lesson/${taught}`, about: 'The lesson that teaches this', section: 'Lesson' });
  }
  // One from each open page in turn, so that no page decides alone.
  for (let i = 0; i < 3; i++) for (const path of open) take(PAGES.find((p) => p.path === WITH[readPath(path).screen]?.[i]));
  return found.slice(0, 4);
}
