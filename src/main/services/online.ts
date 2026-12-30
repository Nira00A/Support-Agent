import { addDays, localDay } from '../../shared/dates.ts';
import type { AppEvent, LeetState, NewsState, SyncState } from '../../shared/types.ts';
import { Assistant } from './assistant.ts';
import { Coach } from './coach.ts';
import type { Agents } from './agents.ts';
import { AgentError } from './cli.ts';
import type { Fetcher } from './fetcher.ts';
import { HttpError } from './fetcher.ts';
import type { Services } from './index.ts';
import type { AcceptedSubmission } from './leetcode.ts';
import type { Secrets } from './secrets.ts';
import { chooseNews, HACKATHON_SOURCES, kaggleRequest, NEWS_SOURCES, parseKaggle, parsePlaylistFeed, parseYouTube, type HackathonSource, type NewsItem, type NewsSource } from './sources.ts';

const DAY = 24 * 3_600_000;
const LEETCODE_EVERY = 30 * 60_000;
const NEW_IDEAS = 5;
const SUMMARY_TRIES = 3;

export type LeetSync = (args: { user: string; cookie: string | null; signal: AbortSignal }) => Promise<AcceptedSubmission[]>;
export interface OnlineParts {
  fetcher: Fetcher; agents: Agents; secrets: Secrets; leetSync: LeetSync; emit: (event: AppEvent) => void;
  newsSources?: readonly NewsSource[]; hackathonSources?: readonly HackathonSource[];
}

/** Everything that needs the internet, for one open data folder. Nothing else in the app waits for it. */
export class Online {
  readonly #s: Services;
  readonly #p: OnlineParts;
  readonly #abort = new AbortController();
  readonly assistant: Assistant;
  readonly coach: Coach;
  #running: Promise<void> | null = null;
  #newsRunning = false;

  constructor(services: Services, parts: OnlineParts) {
    this.#s = services;
    this.#p = parts;
    this.assistant = new Assistant(services, parts.agents, parts.emit);
    this.coach = new Coach(services, parts.agents);
  }

  get signal(): AbortSignal { return this.#abort.signal; }

  close(): void { this.assistant.stop(); this.#abort.abort(); this.#p.agents.stop(); }

  /** Called when the app opens and whenever its window comes back to the front. Only what is due runs. */
  refresh(only?: 'news' | 'hackathons' | 'leetcode'): Promise<void> {
    // Asking by hand while an update runs waits for it, then looks again.
    if (this.#running) return only ? this.#running.then(() => this.refresh(only)) : this.#running;
    const run = async () => {
      const settings = this.#s.settings.get();
      const due = (source: 'news' | 'hackathons' | 'leetcode', every: number, on: boolean) => (only ? only === source : on && this.#s.updates.due(source, every));
      const tasks: Promise<void>[] = [];
      if (due('leetcode', LEETCODE_EVERY, Boolean(settings.leetcodeUser))) tasks.push(this.#guard('leetcode', () => this.#leetcode()));
      if (due('news', DAY, settings.newsOn)) tasks.push(this.#guard('news', () => this.#news()));
      if (due('hackathons', DAY, settings.hackathonsOn)) tasks.push(this.#guard('hackathons', () => this.#hackathons()));
      await Promise.all(tasks);
      await this.#summaries();
    };
    this.#running = run().catch((error: unknown) => { if (!this.signal.aborted) console.error('update:', error); }).finally(() => { this.#running = null; });
    return this.#running;
  }

  newsState(): NewsState {
    const { news, updates, settings } = this.#s;
    const sync = updates.get('news');
    return {
      days: news.days(), sync, running: this.#newsRunning,
      nextAt: settings.get().newsOn && sync.succeededAt ? new Date(Date.parse(sync.succeededAt) + DAY).toISOString() : null,
      sources: (this.#p.newsSources ?? NEWS_SOURCES).map(({ id, name }) => ({ id, name, ...updates.get(`news:${id}`) })),
    };
  }

  hackathonState(): { sources: ({ id: string; name: string } & SyncState)[]; sync: SyncState } {
    const { updates } = this.#s;
    return { sync: updates.get('hackathons'), sources: (this.#p.hackathonSources ?? HACKATHON_SOURCES).map(({ id, name }) => ({ id, name, ...updates.get(`hackathons:${id}`) })) };
  }

  leetState(): LeetState {
    return { ...this.#s.leetcode.state(), user: this.#s.settings.get().leetcodeUser, hasCookie: this.#p.secrets.has('leetcode'), sync: this.#s.updates.get('leetcode') };
  }

  /** Runs one kind of update, and notes how it went. A closed data folder is never written to. */
  async #guard(source: string, work: () => Promise<void>): Promise<void> {
    const { updates } = this.#s;
    updates.tried(source);
    try {
      await work();
      if (!this.signal.aborted) updates.worked(source);
    } catch (error) {
      if (!this.signal.aborted) updates.failed(source, error);
    } finally {
      if (!this.signal.aborted) this.#p.emit({ type: 'changed', what: 'data' });
    }
  }

  async #leetcode(): Promise<void> {
    const { settings, leetcode } = this.#s;
    const user = settings.get().leetcodeUser;
    if (!user) throw new Error('Enter your LeetCode username in Connected apps first.');
    const found = await this.#p.leetSync({ user, cookie: this.#p.secrets.get('leetcode'), signal: this.signal });
    if (this.signal.aborted) return;
    const added = leetcode.record(found);
    if (added) this.#p.emit({ type: 'notice', tone: 'info', text: `LeetCode: ${added} ${added === 1 ? 'problem' : 'problems'} added.` });
  }

  async #news(): Promise<void> {
    const { news, updates, now, notes } = this.#s;
    this.#newsRunning = true;
    this.#p.emit({ type: 'changed', what: 'data' });
    try {
      const failed: string[] = [];
      const found = await Promise.all((this.#p.newsSources ?? NEWS_SOURCES).map(async (source): Promise<{ source: NewsSource; items: NewsItem[] }> => {
        try {
          const items = source.parse(await this.#p.fetcher.text(source.url(now()), { signal: this.signal }));
          if (!this.signal.aborted) updates.worked(`news:${source.id}`);
          return { source, items };
        } catch (error) {
          failed.push(source.name);
          if (!this.signal.aborted) updates.failed(`news:${source.id}`, error);
          return { source, items: [] };
        }
      }));
      if (this.signal.aborted) return;
      if (failed.length === found.length) throw new Error('No news source could be reached. Check your internet connection.');
      news.save(chooseNews(found, news.known(), now()), failed);
      news.prune(new Set(notes.list().filter((n) => n.item.startsWith('article/')).map((n) => n.item.slice(8))));
    } finally { this.#newsRunning = false; }
  }

  async #hackathons(): Promise<void> {
    const { hackathons, updates, now } = this.#s;
    const today = localDay(now());
    let failures = 0;
    const sources = this.#p.hackathonSources ?? HACKATHON_SOURCES;
    const lists = await Promise.all(sources.map(async (source) => {
      try {
        const { url, ...request } = source.request;
        const items = source.parse(await this.#p.fetcher.text(url, { ...request, signal: this.signal }), today);
        if (!this.signal.aborted) updates.worked(`hackathons:${source.id}`);
        return items;
      } catch (error) {
        failures++;
        if (!this.signal.aborted) updates.failed(`hackathons:${source.id}`, error);
        return [];
      }
    }));
    if (this.signal.aborted) return;
    hackathons.merge(lists.flat());
    // Kaggle shows its own error in Connected apps. It must not make the other sites look broken.
    const kaggle = this.#p.secrets.has('kaggle') && await this.kaggle().then(() => true, () => false);
    if (!kaggle && sources.length > 0 && failures === sources.length) throw new Error('No hackathon site could be reached. Check your internet connection.');
  }

  /** Lists open competitions and marks the ones the owner entered. */
  async kaggle(token = this.#p.secrets.get('kaggle')): Promise<void> {
    const { hackathons, updates, now } = this.#s;
    if (!token) throw new Error('Kaggle is not connected.');
    try {
      const today = localDay(now());
      const read = async (entered: boolean) => { const { url, ...request } = kaggleRequest(token, entered); return parseKaggle(await this.#p.fetcher.text(url, { ...request, signal: this.signal }), today); };
      const [open, mine] = await Promise.all([read(false), read(true)]);
      if (this.signal.aborted) return;
      hackathons.merge([...open, ...mine].map((c) => c.listing));
      for (const c of [...mine, ...open.filter((o) => o.entered)]) if (!hackathons.get(c.listing.id).joined) hackathons.join(c.listing.id, true);
      updates.worked('kaggle');
    } catch (error) {
      const reason = error instanceof HttpError && (error.status === 401 || error.status === 403) ? new Error('Kaggle did not accept that token. Create a new one and paste it whole.') : error;
      if (!this.signal.aborted) updates.failed('kaggle', reason);
      throw reason;
    }
  }

  /** The two automatic calls: the day's news, and ideas for new hackathons. Each at most a few tries a day. */
  async #summaries(): Promise<void> {
    const { settings, news, hackathons, updates, now, db } = this.#s;
    const today = localDay(now());
    const wanted = settings.get();
    const edition = news.days()[0]?.day;
    const tries = (kind: string) => db.get<{ n: number }>('SELECT COUNT(*) AS n FROM claude_calls WHERE day = ? AND kind = ?', today, kind)!.n;
    const jobs: [string, () => Promise<void>][] = [];
    if (wanted.newsOn && wanted.newsSummaries && edition && edition >= addDays(today, -1) && news.unsummed(edition).length && updates.due('news-summary', 0) && tries('news') < SUMMARY_TRIES) jobs.push(['news-summary', () => this.assistant.summariseNews(edition, this.signal)]);
    if (wanted.hackathonsOn && wanted.hackathonIdeas && updates.due('ideas', DAY) && tries('ideas') < SUMMARY_TRIES) {
      const fresh = hackathons.list().filter((h) => h.ideas.length === 0 && h.endsOn >= addDays(today, 3)).sort((a, b) => Number(b.joined) - Number(a.joined)).slice(0, NEW_IDEAS);
      if (fresh.length) jobs.push(['ideas', () => this.assistant.ideas(fresh, 1, this.signal, 1)]);
    }
    if (jobs.length === 0 || this.signal.aborted) return;
    const status = await this.#p.agents.current().status();
    if (this.signal.aborted) return;
    for (const [source, job] of jobs) await this.#guard(source, async () => { if (status.state !== 'ready') throw new AgentError(status.message); await job(); });
  }

  // ---------- YouTube ----------

  async addCourse(input: { title: string; links: string }): Promise<number> {
    const found = input.links.split(/\s+/).filter(Boolean).map((link) => parseYouTube(link));
    if (found.length === 0 || found.some((f) => f === null)) throw new Error('Paste YouTube links to playlists or videos, one on each line.');
    const videos: { id: string; title: string }[] = [];
    let title = input.title.trim();
    let playlist = '';
    for (const link of found) {
      if (link!.playlist) {
        const feed = await this.#playlist(link!.playlist);
        // Only a course made from one playlist can follow it as it grows.
        if (found.length === 1) playlist = link!.playlist;
        title ||= feed.title;
        videos.push(...feed.videos);
        if (link!.video && !feed.videos.some((v) => v.id === link!.video)) videos.unshift({ id: link!.video, title: '' });
      } else videos.push({ id: link!.video, title: '' });
    }
    await this.#fillTitles(videos);
    if (this.signal.aborted) throw new Error('Cancelled.');
    return this.#s.courses.add({ title: title || videos[0]?.title || 'New course', playlist, videos });
  }

  /** The player knows the whole playlist, while the feed lists only its latest 15. */
  async setPlaylist(course: number, ids: readonly string[]): Promise<void> {
    const { courses } = this.#s;
    const old = new Map(courses.get(course).videos.map((v) => [v.id, v.title]));
    if (ids.length === old.size && ids.every((id) => old.has(id)) && [...old.values()].every(Boolean)) return;
    courses.setVideos(course, ids.map((id) => ({ id, title: old.get(id) ?? '' })));
    this.#p.emit({ type: 'changed', what: 'data' });
    const missing = ids.filter((id) => !old.get(id)).map((id) => ({ id, title: '' }));
    await this.#fillTitles(missing);
    if (this.signal.aborted) return;
    for (const v of missing) if (v.title) courses.setTitle(course, v.id, v.title);
    this.#p.emit({ type: 'changed', what: 'data' });
  }

  async addVideos(course: number, links: string): Promise<void> {
    const found = links.split(/\s+/).filter(Boolean).map((link) => parseYouTube(link));
    if (found.length === 0 || found.some((f) => f === null)) throw new Error('Paste YouTube links, one on each line.');
    const videos = (await Promise.all(found.map(async (f) => (f!.video ? [{ id: f!.video, title: '' }] : (await this.#playlist(f!.playlist)).videos)))).flat();
    await this.#fillTitles(videos);
    if (!this.signal.aborted) this.#s.courses.append(course, videos);
  }

  async #playlist(id: string) {
    const url = `https://www.youtube.com/playlist?list=${id}`;
    const [feed, info] = await Promise.all([
      this.#p.fetcher.text(`https://www.youtube.com/feeds/videos.xml?playlist_id=${id}`, { signal: this.signal }).then(parsePlaylistFeed).catch((error: unknown) => { if (error instanceof HttpError) return null; throw error; }),
      this.#embed(url),
    ]);
    if (!feed && !info) throw new Error('YouTube does not show that playlist to others. Make it public or unlisted, then try again.');
    return { title: info || feed?.title || '', videos: feed?.videos ?? [] };
  }

  /** A title from YouTube's public embed information, or nothing. */
  async #embed(url: string): Promise<string> {
    try {
      const { title } = JSON.parse(await this.#p.fetcher.text(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`, { signal: this.signal })) as { title?: unknown };
      return typeof title === 'string' ? title.slice(0, 200) : '';
    } catch { return ''; }
  }

  async #fillTitles(videos: { id: string; title: string }[]): Promise<void> {
    const queue = videos.filter((v) => !v.title);
    const worker = async () => { for (let v = queue.shift(); v && !this.signal.aborted; v = queue.shift()) v.title = await this.#embed(`https://www.youtube.com/watch?v=${v.id}`); };
    await Promise.all(Array.from({ length: 4 }, worker));
  }
}
