import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { daysBetween, formatDay, localDay } from '../../shared/dates.ts';
import type { Course, CourseVideo } from '../../shared/types.ts';
import { Icon } from '../components/marks.tsx';
import { NotePanel, usePadOf, writeInNote } from '../components/NotePanel.tsx';
import { Confirm, Dialog, Empty, Meter, PageHead } from '../components/ui.tsx';
import { call, go, goBack, keep, noteRoute, openLink, plural, refresh, swap, toast, useAction, useCall, useKept, useKey } from '../lib.ts';
import { usePane } from '../panes.ts';

const EMBED = 'https://www.youtube-nocookie.com/embed/';
const clock = (total: number) => { const [h, m, s] = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), Math.floor(total % 60)]; return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s).padStart(2, '0')}`; };
const watched = (c: Course) => c.videos.filter((v) => v.watched).length;
/** The first video not yet finished, or the first of all. */
const resumeAt = (c: Course) => c.videos.find((v) => !v.watched) ?? c.videos[0];

export function Courses() {
  const { data: courses } = useCall('courses.list');
  const [adding, setAdding] = useState(false);
  if (!courses) return null;
  return (
    <div className="page">
      <PageHead title="Courses" detail="YouTube playlists and videos, with your notes under each one."><button type="button" className="primary" onClick={() => setAdding(true)}>Add course</button></PageHead>
      {courses.length === 0 && <Empty>No courses yet. Paste a YouTube playlist link to start, or build your own course from single videos.</Empty>}
      <div className="cards">
        {courses.map((c) => {
          const next = resumeAt(c);
          const done = watched(c);
          return (
            <article key={c.id} className="card course">
              <h2><a href={`#/courses/${c.id}`}>{c.title}</a></h2>
              <p className="muted">{done} of {plural(c.videos.length, 'video')} watched{c.endsOn && `, finish by ${formatDay(c.endsOn, { day: 'numeric', month: 'short' })}`}</p>
              <Meter value={c.videos.length ? done / c.videos.length : 0} color="red" label="Videos watched" />
              <a className="button" href={`#/courses/${c.id}`}><Icon name="play" />{done === c.videos.length && done > 0 ? 'Watch again' : done || next?.seconds ? 'Continue' : 'Start'}</a>
              {next && <p className="hint">Next: {next.title || 'Untitled video'}{next.seconds > 0 && ` at ${clock(next.seconds)}`}</p>}
            </article>
          );
        })}
      </div>
      {adding && <Add onClose={() => setAdding(false)} />}
    </div>
  );
}

function Add({ onClose }: { onClose: () => void }) {
  const [links, setLinks] = useState('');
  const [title, setTitle] = useState('');
  const add = useAction('courses.add', (id) => { onClose(); go(`courses/${id}`); });
  return (
    <Dialog title="Add course" onClose={onClose}>
      <form className="fields" onSubmit={(e) => { e.preventDefault(); add.mutate({ title: title.trim(), links }); }}>
        <label>YouTube links<textarea autoFocus required value={links} placeholder={'https://www.youtube.com/playlist?list=...\nor video links, one on each line'} onChange={(e) => setLinks(e.target.value)} /></label>
        <label>Name (optional)<input value={title} placeholder="Taken from the playlist when empty" onChange={(e) => setTitle(e.target.value)} /></label>
        <div className="actions"><button type="submit" className="primary" disabled={add.isPending || !links.trim()}>{add.isPending ? 'Reading the playlist' : 'Add course'}</button></div>
      </form>
    </Dialog>
  );
}

/** Opens a video wherever it is, for links from notes and search. */
export function VideoLink({ id }: { id: string }) {
  const { data: courses } = useCall('courses.list');
  const { data: note } = useCall('notes.forItem', `video/${id}`);
  const course = courses?.find((c) => c.videos.some((v) => v.id === id));
  useEffect(() => { if (course) { keep(`course-video:${course.id}`, id); swap(`courses/${course.id}`); } }, [course, id]);
  if (!courses || course) return null;
  return <div className="page"><PageHead title="Not in a course" back="courses" detail="That video was removed from its course." />{note && <p>Your note on it is still here: <a href={`#/${noteRoute(note.id)}`}>{note.title}</a></p>}</div>;
}

// ---------- One course ----------

interface Heard { seconds: number; duration: number; video: string; playlist: string[]; playing: boolean }

/** What YouTube's player says about itself. Everything in the message is checked, since it comes from a web page. */
function hear(data: unknown): Partial<Heard> {
  try {
    const { event, info } = JSON.parse(String(data)) as { event?: string; info?: Record<string, unknown> };
    if ((event !== 'infoDelivery' && event !== 'initialDelivery') || !info) return {};
    const said: Partial<Heard> = {};
    const number = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e6;
    const isId = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{11}$/.test(v);
    if (number(info['currentTime'])) said.seconds = info['currentTime'] as number;
    if (number(info['duration'])) said.duration = info['duration'] as number;
    if (typeof info['playerState'] === 'number') said.playing = info['playerState'] === 1;
    const video = (info['videoData'] as { video_id?: unknown } | undefined)?.video_id;
    if (isId(video)) said.video = video;
    if (Array.isArray(info['playlist'])) said.playlist = info['playlist'].filter(isId).slice(0, 1000);
    return said;
  } catch { return {}; }
}

export function CourseScreen({ id }: { id: number }) {
  const { data: courses } = useCall('courses.list');
  const course = courses?.find((c) => c.id === id);
  if (!courses) return null;
  if (!course) return <div className="page"><PageHead title="Not found" back="courses" detail="That course was deleted." /></div>;
  return <Watch key={id} course={course} />;
}

function Watch({ course }: { course: Course }) {
  const [current, setCurrent] = useKept<string>(`course-video:${course.id}`, resumeAt(course)?.id ?? '');
  const [dialog, setDialog] = useState<'add' | 'edit' | 'delete' | null>(null);
  const video = course.videos.find((v) => v.id === current) ?? resumeAt(course);
  const mark = useAction('courses.watched');
  const drop = useAction('courses.removeVideo');
  const remove = useAction('courses.remove', () => goBack('courses'));
  const player = usePlayer(course, video, setCurrent);
  const stamp = () => { if (video && player.time !== null) writeInNote(`video/${video.id}`, `[${clock(player.time)}](https://youtu.be/${video.id}?t=${Math.floor(player.time)}) `); };
  // The note may be on a screen of its own, and then that is the one in use.
  const { active } = usePane();
  const pad = usePadOf(`video/${video?.id ?? ''}`);
  useKey((e) => (active || Boolean(pad?.active)) && e.altKey && e.key.toLowerCase() === 't', stamp, true);

  // A time in the note jumps the player instead of opening a browser.
  const follow = (url: string) => {
    const [, target, at] = url.match(/^https:\/\/youtu\.be\/([\w-]{11})(?:\?t=(\d+))?$/) ?? [];
    if (!target || !course.videos.some((v) => v.id === target)) return false;
    player.open(target, Number(at ?? 0));
    return true;
  };
  const at = video ? course.videos.indexOf(video) : -1;
  const next = course.videos[at + 1];

  return (
    <div className="page">
      <PageHead title={course.title} back="courses" detail={`${watched(course)} of ${plural(course.videos.length, 'video')} watched${pace(course)}`}>
        <button type="button" onClick={() => setDialog('add')}>Add videos</button><button type="button" onClick={() => setDialog('edit')}>Name and dates</button><button type="button" onClick={() => setDialog('delete')}>Delete</button>
      </PageHead>
      {!video ? <Empty>This course has no videos yet. Use "Add videos".</Empty> : (
        <div className="watch">
          <div className="stack">
            <div className="player">{player.src && <iframe ref={player.frame} key={player.src} src={player.src} title={video.title || 'YouTube video'} allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen onLoad={player.listen} />}</div>
            {player.silent && <p className="notice">YouTube has not answered yet, so your place is not being saved. Check your internet connection, or <button type="button" className="link" onClick={() => openLink(`https://www.youtube.com/watch?v=${video.id}`)}>open it on YouTube</button>.</p>}
            <div className="now"><h2>{video.title || 'Untitled video'}</h2><div className="actions"><button type="button" onClick={() => mark.mutate({ id: course.id, video: video.id, on: !video.watched })}>{video.watched ? <><Icon name="check" />Watched</> : 'Mark as watched'}</button>{next && <button type="button" onClick={() => player.open(next.id, next.seconds)}>Next video</button>}<button type="button" className="icon-button" aria-label="Open on YouTube" title="Open on YouTube" onClick={() => openLink(`https://www.youtube.com/watch?v=${video.id}`)}><Icon name="out" /></button></div></div>
            <NotePanel item={`video/${video.id}`} title={video.title || `Video ${video.id}`} onLink={follow} tools={<button type="button" className="chip" disabled={player.time === null} title={player.time === null ? 'Play the video first' : `Insert ${clock(player.time)} (Alt+T)`} onClick={stamp}><Icon name="clock" size={13} />Insert time</button>} />
          </div>
          <ol className="video-list" aria-label="Videos">
            {course.videos.map((v, i) => (
              <li key={v.id} className={v.watched ? 'done' : undefined}>
                <button type="button" aria-current={v.id === video.id ? 'true' : undefined} onClick={() => player.open(v.id, v.watched ? 0 : v.seconds)}>
                  <span className="muted">{v.watched ? <Icon name="check" size={14} /> : i + 1}</span><span>{v.title || 'Untitled video'}</span>{v.duration > 0 && <span className="muted">{clock(v.duration)}</span>}
                  {!v.watched && v.seconds > 0 && v.duration > 0 && <Meter value={v.seconds / v.duration} color="red" label="Watched so far" />}
                </button>
                {course.videos.length > 1 && <button type="button" className="icon-button" aria-label={`Remove ${v.title || 'video'}`} title="Remove from course" onClick={() => drop.mutate({ id: course.id, video: v.id })}><Icon name="close" size={12} /></button>}
              </li>
            ))}
          </ol>
        </div>
      )}
      {dialog === 'add' && <AddVideos id={course.id} onClose={() => setDialog(null)} />}
      {dialog === 'edit' && <Edit course={course} onClose={() => setDialog(null)} />}
      {dialog === 'delete' && <Confirm title={`Delete ${course.title}?`} text="Its place in each video goes too. Your notes stay." action="Delete course" onConfirm={() => remove.mutate(course.id)} onClose={() => setDialog(null)} />}
    </div>
  );
}

function pace(c: Course): string {
  if (!c.endsOn) return '';
  const [days, left] = [daysBetween(localDay(), c.endsOn) + 1, c.videos.length - watched(c)];
  if (left === 0) return '. Finished';
  if (days <= 0) return '. The end date has passed';
  return `. About ${plural(Math.ceil(left / days), 'video')} a day to finish by ${formatDay(c.endsOn, { day: 'numeric', month: 'short' })}`;
}

/** Runs YouTube's own player in its frame, and keeps the place reached in each video. */
function usePlayer(course: Course, video: CourseVideo | undefined, onVideo: (id: string) => void) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [loaded, setLoaded] = useState(() => (video ? { id: video.id, start: video.watched ? 0 : Math.floor(video.seconds), play: false } : null));
  const [time, setTime] = useState<number | null>(null);
  const [silent, setSilent] = useState(false);
  const heard = useRef<Heard>({ seconds: 0, duration: 0, video: video?.id ?? '', playlist: [], playing: false });
  const latest = useRef({ course, onVideo });
  latest.current = { course, onVideo };
  const src = useMemo(() => {
    if (!loaded) return null;
    const query = new URLSearchParams({ enablejsapi: '1', rel: '0', playsinline: '1', ...(loaded.start ? { start: String(loaded.start) } : {}), ...(loaded.play ? { autoplay: '1' } : {}), ...(course.playlist ? { list: course.playlist } : {}) });
    return `${EMBED}${loaded.id}?${query}`;
  }, [loaded, course.playlist]);

  const tell = useCallback((message: object) => frame.current?.contentWindow?.postMessage(JSON.stringify(message), new URL(EMBED).origin), []);
  const saved = useRef(0);
  const answered = useRef(false);
  // A page that fails to load says nothing, so silence is the only sign of it.
  useEffect(() => {
    answered.current = false;
    setSilent(false);
    const timer = setTimeout(() => setSilent(!answered.current), 10_000);
    return () => clearTimeout(timer);
  }, [src]);
  const save = useCallback(async () => {
    const { video: id, seconds, duration } = heard.current;
    if (!id || Math.abs(seconds - saved.current) < 1) return;
    saved.current = seconds;
    await call('courses.progress', { id: latest.current.course.id, video: id, seconds: Math.floor(seconds), duration: Math.floor(duration) }).catch(() => {});
  }, []);

  useEffect(() => {
    let last = 0;
    const listener = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || e.origin !== new URL(EMBED).origin) return;
      setSilent(false);
      answered.current = true;
      const said = hear(e.data);
      const before = heard.current;
      const { course: c } = latest.current;
      // The player moves on by itself inside a playlist.
      if (said.video && said.video !== before.video) {
        void save().then(refresh);
        heard.current = { ...before, seconds: 0, duration: 0 };
        saved.current = 0;
        if (c.videos.some((v) => v.id === said.video)) latest.current.onVideo(said.video);
      }
      heard.current = { ...heard.current, ...said };
      if (said.seconds !== undefined && Math.floor(said.seconds) !== last) { last = Math.floor(said.seconds); setTime(last); }
      if (said.playing === false && before.playing) void save().then(refresh);
      // The player knows the whole playlist, however long it is.
      if (said.playlist?.length && c.playlist && said.playlist.join() !== before.playlist.join() && said.playlist.some((v) => !c.videos.some((x) => x.id === v))) void call('courses.playlist', { id: c.id, videos: said.playlist }).then(refresh).catch((x: Error) => toast(x.message, 'error'));
    };
    addEventListener('message', listener);
    const timer = setInterval(() => { if (heard.current.playing) void save(); }, 5_000);
    return () => { removeEventListener('message', listener); clearInterval(timer); void save().then(refresh); };
  }, [save]);

  return {
    frame, src, time, silent,
    /** The player answers only once it has been told that somebody listens, so this asks a few times. */
    listen: () => { for (const wait of [0, 300, 1000, 2500]) setTimeout(() => tell({ event: 'listening', id: 1, channel: 'widget' }), wait); },
    open: (id: string, start: number) => {
      if (id === heard.current.video && time !== null) { tell({ event: 'command', func: 'seekTo', args: [start, true] }); tell({ event: 'command', func: 'playVideo', args: [] }); return; }
      void save().then(refresh);
      heard.current = { seconds: 0, duration: 0, video: id, playlist: heard.current.playlist, playing: false };
      saved.current = 0;
      setTime(null);
      setLoaded({ id, start: Math.floor(start), play: true });
      onVideo(id);
    },
  };
}

function AddVideos({ id, onClose }: { id: number; onClose: () => void }) {
  const [links, setLinks] = useState('');
  const add = useAction('courses.addVideos', onClose);
  return (
    <Dialog title="Add videos" onClose={onClose}>
      <form className="fields" onSubmit={(e) => { e.preventDefault(); add.mutate({ id, links }); }}>
        <label>YouTube links, one on each line<textarea autoFocus required value={links} onChange={(e) => setLinks(e.target.value)} /></label>
        <div className="actions"><button type="submit" className="primary" disabled={add.isPending || !links.trim()}>{add.isPending ? 'Adding' : 'Add videos'}</button></div>
      </form>
    </Dialog>
  );
}

function Edit({ course, onClose }: { course: Course; onClose: () => void }) {
  const [v, setV] = useState({ title: course.title, startsOn: course.startsOn ?? '', endsOn: course.endsOn ?? '' });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      if (v.title.trim() !== course.title) await call('courses.rename', { id: course.id, title: v.title });
      await call('courses.schedule', { id: course.id, startsOn: v.startsOn || null, endsOn: v.endsOn || null });
      await refresh();
      onClose();
    } catch (e) { toast((e as Error).message, 'error'); setBusy(false); }
  };
  return (
    <Dialog title="Name and dates" onClose={onClose}>
      <form className="fields" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <label>Name<input autoFocus required value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></label>
        <div className="pair"><label>Start<input type="date" required={Boolean(v.endsOn)} value={v.startsOn} onChange={(e) => setV({ ...v, startsOn: e.target.value })} /></label><label>Finish by<input type="date" required={Boolean(v.startsOn)} min={v.startsOn} value={v.endsOn} onChange={(e) => setV({ ...v, endsOn: e.target.value })} /></label></div>
        <p className="hint">With both dates, the course appears in your calendar.</p>
        <div className="actions"><button type="submit" className="primary" disabled={busy}>Save</button></div>
      </form>
    </Dialog>
  );
}
