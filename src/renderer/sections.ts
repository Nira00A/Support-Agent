/** Every section of the app and the pages in it. The bar, the strip below it, search and the back button all read this. */
export interface Page { label: string; path: string; about: string }
export interface Section { label: string; path: string; owns: string[]; pages?: Page[] }

export const SECTIONS: Section[] = [
  { label: 'Today', path: 'today', owns: ['today'] },
  { label: 'Learn', path: 'roadmap', owns: ['roadmap', 'lesson', 'courses', 'course', 'video', 'projects', 'revision', 'my-hackathons', 'notes', 'note', 'news', 'article'], pages: [
    { label: 'Roadmap', path: 'roadmap', about: 'Your path, lesson by lesson' },
    { label: 'Courses', path: 'courses', about: 'YouTube playlists with notes' },
    { label: 'Projects', path: 'projects', about: 'One portfolio project per role' },
    { label: 'Revision sheets', path: 'revision', about: 'A page per lesson for the last day' },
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
    { label: 'Mistakes', path: 'mistakes', about: 'Your weak points, until they are fixed' },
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
  { label: 'Jobs', path: 'jobs', owns: ['jobs', 'statistics', 'resumes', 'posts'], pages: [
    { label: 'Applications', path: 'jobs', about: 'What you sent, by site' },
    { label: 'Statistics', path: 'statistics', about: 'Which sites and resumes get replies' },
    { label: 'Resume match', path: 'resumes', about: 'Your resume against a job' },
    { label: 'LinkedIn posts', path: 'posts', about: 'Share what you learned' },
  ] },
  { label: 'Settings', path: 'settings', owns: ['settings'] },
];

/** The main page above each deeper one, for a back button with no history behind it. */
export const PARENTS: Record<string, string> = {
  lesson: 'roadmap', course: 'courses', courses: 'courses', video: 'courses', map: 'maps', question: 'practice', exercise: 'practice/exercises', leetcode: 'leetcode', hackathons: 'hackathons', article: 'news',
  'take-homes': 'take-homes', companies: 'companies', interview: 'mock',
};

export const addressOf = (screen: string, id: string) => (id && ['practice', 'settings'].includes(screen) ? `${screen}/${id}` : screen);
