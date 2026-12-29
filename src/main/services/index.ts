import { Activity, type Clock } from './activity.ts';
import { Applications } from './applications.ts';
import type { ContentStore } from './content.ts';
import type { Db } from './database.ts';
import { Exercises } from './exercises.ts';
import { Learning } from './learning.ts';
import { Roadmaps } from './roadmaps.ts';
import { SettingsStore } from './settings.ts';
import { Today } from './today.ts';

export type Services = ReturnType<typeof createServices>;

/** Everything that works on one open data folder. Built again after the folder moves. */
export function createServices({ db, content, checkScript, now = () => new Date() }: { db: Db; content: ContentStore; checkScript: string; now?: Clock }) {
  const settings = new SettingsStore(db);
  const activity = new Activity(db, now);
  const learning = new Learning(db, content, activity, now);
  const applications = new Applications(db, activity, now);
  const exercises = new Exercises({ db, content, activity, checkScript, now });
  const roadmaps = new Roadmaps(db.dir, now);
  const today = new Today({ db, content, settings, activity, learning, applications, now });
  return { db, content, settings, activity, learning, applications, exercises, roadmaps, today, now };
}
