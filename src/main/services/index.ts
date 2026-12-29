import { Activity, type Clock } from './activity.ts';
import { Applications } from './applications.ts';
import type { ContentStore } from './content.ts';
import { Calendar } from './calendar.ts';
import { Collections } from './collections.ts';
import { Courses } from './courses.ts';
import type { Db } from './database.ts';
import { Exercises } from './exercises.ts';
import { Hackathons } from './hackathons.ts';
import { Learning } from './learning.ts';
import { LeetCode } from './leetcode.ts';
import { News } from './news.ts';
import { Notes } from './notes.ts';
import { Questions } from './questions.ts';
import { Reviews } from './reviews.ts';
import { Roadmaps } from './roadmaps.ts';
import { SettingsStore } from './settings.ts';
import { Today } from './today.ts';
import { Updates } from './updates.ts';

export type Services = ReturnType<typeof createServices>;

/** Everything that works on one open data folder. Built again after the folder moves. */
export function createServices({ db, content, checkScript, now = () => new Date() }: { db: Db; content: ContentStore; checkScript: string; now?: Clock }) {
  const settings = new SettingsStore(db);
  const activity = new Activity(db, now);
  const reviews = new Reviews(db, now);
  const questions = new Questions(db, content, reviews, now);
  const learning = new Learning(db, content, activity, reviews, now);
  const applications = new Applications(db, activity, now);
  const exercises = new Exercises({ db, content, activity, checkScript, written: (id) => questions.stored(id), now });
  const roadmaps = new Roadmaps(db.dir, now);
  const notes = new Notes(db.dir, activity, now);
  const collections = new Collections(db, content, learning, now);
  const leetcode = new LeetCode({ db, content, activity, reviews, now });
  const courses = new Courses(db, activity);
  const hackathons = new Hackathons(db, activity, now);
  const calendar = new Calendar({ db, settings, learning, applications, courses, hackathons, now });
  const news = new News(db, now);
  const updates = new Updates(db, now);
  const today = new Today({ db, content, settings, activity, learning, applications, leetcode, hackathons, now });
  return { db, content, settings, activity, learning, applications, exercises, roadmaps, today, questions, notes, collections, leetcode, courses, hackathons, calendar, news, updates, now };
}
