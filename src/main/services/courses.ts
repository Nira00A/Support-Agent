import type { Day } from '../../shared/dates.ts';
import type { Course, CourseVideo } from '../../shared/types.ts';
import type { Activity } from './activity.ts';
import type { Db } from './database.ts';

/** Past this share of a video, it counts as watched. Credits and outros need no watching. */
const WATCHED = 0.92;
const VIDEO_ID = /^[\w-]{11}$/;

interface VideoRow extends Omit<CourseVideo, 'watched'> { course_id: number; watched: number }

/** YouTube playlists and videos, with the place reached in each. */
export class Courses {
  readonly #db: Db;
  readonly #activity: Activity;
  constructor(db: Db, activity: Activity) { this.#db = db; this.#activity = activity; }

  list(): Course[] {
    const videos = this.#db.all<VideoRow>('SELECT course_id, id, title, seconds, duration, watched FROM course_videos ORDER BY course_id, position');
    return this.#db.all<Omit<Course, 'videos'>>('SELECT id, title, playlist, starts_on AS startsOn, ends_on AS endsOn FROM courses ORDER BY id DESC')
      .map((c) => ({ ...c, videos: videos.filter((v) => v.course_id === c.id).map(({ course_id: _, watched, ...v }) => ({ ...v, watched: watched === 1 })) }));
  }

  get(id: number): Course {
    const course = this.list().find((c) => c.id === id);
    if (!course) throw new Error('That course no longer exists.');
    return course;
  }

  add({ title, playlist, videos }: { title: string; playlist: string; videos: readonly { id: string; title: string }[] }): number {
    return this.#db.tx(() => {
      const id = Number(this.#db.run('INSERT INTO courses (title, playlist) VALUES (?, ?)', title, playlist).lastInsertRowid);
      this.setVideos(id, videos);
      return id;
    });
  }

  rename(id: number, title: string): void { this.#db.run('UPDATE courses SET title = ? WHERE id = ?', title, id); }

  schedule(id: number, startsOn: Day | null, endsOn: Day | null): void {
    if (startsOn && endsOn && endsOn < startsOn) throw new Error('The course ends before it starts.');
    this.#db.run('UPDATE courses SET starts_on = ?, ends_on = ? WHERE id = ?', startsOn, endsOn, id);
  }

  remove(id: number): void { this.#db.run('DELETE FROM courses WHERE id = ?', id); }

  /** Puts these videos first, in this order. Ones the playlist no longer lists stay at the end with their notes. */
  setVideos(id: number, videos: readonly { id: string; title: string }[]): void {
    this.#db.tx(() => {
      const listed = [...new Map(videos.filter((v) => VIDEO_ID.test(v.id)).map((v) => [v.id, v])).values()];
      const old = this.#db.all<{ id: string }>('SELECT id FROM course_videos WHERE course_id = ? ORDER BY position', id).map((r) => r.id).filter((v) => !listed.some((l) => l.id === v));
      listed.forEach((v, i) => this.#db.run(
        `INSERT INTO course_videos (course_id, id, title, position) VALUES (?, ?, ?, ?)
         ON CONFLICT (course_id, id) DO UPDATE SET position = excluded.position, title = CASE excluded.title WHEN '' THEN title ELSE excluded.title END`, id, v.id, v.title, i));
      old.forEach((v, i) => this.#db.run('UPDATE course_videos SET position = ? WHERE course_id = ? AND id = ?', listed.length + i, id, v));
    });
  }

  /** Adds to the end, keeping what is there. */
  append(id: number, videos: readonly { id: string; title: string }[]): void {
    const now = this.get(id).videos;
    this.setVideos(id, [...now, ...videos.filter((v) => !now.some((n) => n.id === v.id))]);
  }

  removeVideo(id: number, video: string): void { this.#db.run('DELETE FROM course_videos WHERE course_id = ? AND id = ?', id, video); }

  setTitle(id: number, video: string, title: string): void { this.#db.run("UPDATE course_videos SET title = ? WHERE course_id = ? AND id = ? AND title = ''", title, id, video); }

  progress(id: number, video: string, seconds: number, duration: number): void {
    this.#db.run('UPDATE course_videos SET seconds = ?, duration = CASE WHEN ? > 0 THEN ? ELSE duration END WHERE course_id = ? AND id = ?', seconds, duration, duration, id, video);
    if (duration > 0 && seconds / duration >= WATCHED) this.watched(id, video, true);
  }

  watched(id: number, video: string, on: boolean): void {
    this.#db.tx(() => {
      const row = this.#db.get<{ title: string; watched: number }>('SELECT title, watched FROM course_videos WHERE course_id = ? AND id = ?', id, video);
      if (!row || row.watched === (on ? 1 : 0)) return;
      this.#db.run('UPDATE course_videos SET watched = ? WHERE course_id = ? AND id = ?', on ? 1 : 0, id, video);
      if (on) this.#activity.record('video-watched', video, row.title || 'A video');
    });
  }
}
