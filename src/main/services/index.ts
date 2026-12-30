import { Activity, type Clock } from './activity.ts';
import { Applications } from './applications.ts';
import type { ContentStore } from './content.ts';
import { Calendar } from './calendar.ts';
import { Collections } from './collections.ts';
import { Courses } from './courses.ts';
import { Companies } from './companies.ts';
import type { Db } from './database.ts';
import { Exercises } from './exercises.ts';
import { Hackathons } from './hackathons.ts';
import { Interviews } from './interviews.ts';
import { Learning } from './learning.ts';
import { LeetCode } from './leetcode.ts';
import { Mistakes } from './mistakes.ts';
import { News } from './news.ts';
import { Notes } from './notes.ts';
import { Posts } from './posts.ts';
import { Projects } from './projects.ts';
import { Questions } from './questions.ts';
import { ReadinessMeter } from './readiness.ts';
import { Resumes } from './resumes.ts';
import { Reviews } from './reviews.ts';
import { Roadmaps } from './roadmaps.ts';
import { SettingsStore } from './settings.ts';
import { Sheets } from './sheets.ts';
import { TakeHomes } from './take-homes.ts';
import { Today } from './today.ts';
import { Updates } from './updates.ts';

export type Services = ReturnType<typeof createServices>;

/** Everything that works on one open data folder. Built again after the folder moves. */
export function createServices({ db, content, checkScript, now = () => new Date() }: { db: Db; content: ContentStore; checkScript: string; now?: Clock }) {
  const settings = new SettingsStore(db);
  const activity = new Activity(db, now);
  const reviews = new Reviews(db, now);
  const questions = new Questions(db, content, reviews, now);
  const mistakes = new Mistakes(db, content, reviews, activity, now);
  const learning = new Learning(db, content, activity, reviews, mistakes, now);
  const applications = new Applications(db, activity, now);
  const exercises = new Exercises({ db, content, activity, checkScript, written: (id) => questions.stored(id), now });
  const roadmaps = new Roadmaps(db.dir, now);
  const notes = new Notes(db.dir, activity, now);
  const collections = new Collections(db, content, learning, now);
  const leetcode = new LeetCode({ db, content, activity, reviews, now });
  const courses = new Courses(db, activity);
  const hackathons = new Hackathons(db, activity, now);
  const news = new News(db, now);
  const updates = new Updates(db, now);
  const interviews = new Interviews({ db, content, activity, learning, mistakes, now });
  const takeHomes = new TakeHomes(db, content, activity, mistakes, now);
  const companies = new Companies(db, now);
  const calendar = new Calendar({ db, settings, learning, applications, courses, hackathons, companies, takeHomes, now });
  const projects = new Projects(db, content, activity, now);
  const readiness = new ReadinessMeter({ db, content, learning, interviews, projects, takeHomes });
  const today = new Today({ db, content, settings, activity, learning, applications, leetcode, hackathons, mistakes, now });
  return {
    mistakes, interviews, takeHomes, projects, readiness, sheets: new Sheets(db, content), companies, resumes: new Resumes(db, now), posts: new Posts(db, activity, now),
    db, content, settings, activity, learning, applications, exercises, roadmaps, today, questions, notes, collections, leetcode, courses, hackathons, calendar, news, updates, now,
  };
}
