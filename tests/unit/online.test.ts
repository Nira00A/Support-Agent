import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Agents } from '../../src/main/services/agents.ts';
import { cleanEnv, findClaude } from '../../src/main/services/claude.ts';
import { extractProblems } from '../../src/main/services/assistant.ts';
import { Fetcher, type Fetch } from '../../src/main/services/fetcher.ts';
import { Online, type LeetSync } from '../../src/main/services/online.ts';
import { Secrets } from '../../src/main/services/secrets.ts';
import { articleId, chooseNews, HACKATHON_SOURCES, NEWS_SOURCES, parseDateRange, parseFeed, parseYouTube, plainText, type NewsItem } from '../../src/main/services/sources.ts';
import type { AppEvent } from '../../src/shared/types.ts';
import { content, setup, tempDir } from './helpers.ts';

const RAG = 'phases/11-llm-engineering/06-rag';
const fake = join(import.meta.dirname, '..', 'fixtures', 'claude', 'fake-claude.mjs');
const rss = (items: [string, string, string][]) => `<?xml version="1.0"?><rss><channel><title>T</title>${items.map(([t, l, d]) => `<item><title>${t}</title><link>${l}</link><pubDate>${d}</pubDate><description><![CDATA[<p>About ${t} &amp; more</p><script>alert(1)</script>]]></description></item>`).join('')}</channel></rss>`;
const NOW = 'Tue, 29 Dec 2026 08:00:00 GMT';

const open: Online[] = [];
afterEach(() => { for (const o of open.splice(0)) o.close(); });

function start({ mode = 'ok', fetch = () => new Response('', { status: 500 }), leetSync = async () => [] }: { mode?: string; fetch?: (url: string, init: RequestInit) => Response | Promise<Response>; leetSync?: LeetSync } = {}) {
  const s = setup();
  const dir = tempDir();
  const log = join(dir, 'calls.log');
  const events: AppEvent[] = [];
  const asked: string[] = [];
  const secrets = new Secrets(join(dir, 'secrets.json'), { available: () => true, encrypt: (t) => Buffer.from(t).reverse(), decrypt: (b) => Buffer.from(b).reverse().toString() });
  const agents = new Agents({ settings: () => s.settings.get(), stand: { claude: fake }, log: (agent, kind, ok) => s.db.run('INSERT INTO claude_calls (day, kind, ok, agent) VALUES (?, ?, ?, ?)', s.today.today(), kind, ok ? 1 : 0, agent), env: { ...process.env, FAKE_CLAUDE: mode, FAKE_LOG: log, ANTHROPIC_API_KEY: 'secret' } });
  const online = new Online(s, { agents, secrets, leetSync, emit: (e) => events.push(e), fetcher: new Fetcher(async (url, init) => { asked.push(url); return fetch(url, init); }, 300) });
  open.push(online);
  const calls = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { args: string[]; prompt: string; cwd: string; env: string[] }) : []);
  return { ...s, online, claude: agents.get('claude'), secrets, events, asked, calls, dir };
}
const feeds = (title = 'New model') => (url: string) => new Response(url.includes('openai.com') ? rss([[title, `https://openai.com/${title.replace(/\W/g, '-')}`, NOW]]) : '', { status: url.includes('openai.com') ? 200 : 503 });
const quiet = { newsSummaries: false, hackathonIdeas: false, hackathonsOn: false };

describe('the fetcher', () => {
  const get = (fetch: Fetch, url = 'https://openai.com/x', timeout = 200) => new Fetcher(fetch, timeout).text(url);
  it('reaches listed sites over https only, also after a redirect', async () => {
    for (const url of ['http://openai.com/', 'https://evil.com/', 'https://openai.com.evil.com/', 'https://openai.com:8443/', 'https://a@openai.com/', 'file:///etc/passwd']) await expect(get(async () => new Response('x'), url)).rejects.toThrow(/not on the list/);
    const moved = new Response('x'); Object.defineProperty(moved, 'url', { value: 'https://evil.com/' });
    await expect(get(async () => moved)).rejects.toThrow(/may not contact/);
  });
  it('gives up on slow, huge and failing sites', async () => {
    await expect(get((_, init) => new Promise((_r, reject) => init.signal!.addEventListener('abort', () => reject(new Error('aborted')))), undefined, 30)).rejects.toThrow(/too long/);
    await expect(get(async () => new Response(new ReadableStream({ pull: (c) => c.enqueue(new Uint8Array(1024 * 1024)) })))).rejects.toThrow(/5 MB/);
    await expect(get(async () => new Response('', { status: 503 }))).rejects.toThrow(/503/);
    await expect(get(async () => { throw new TypeError('fetch failed'); })).rejects.toThrow(/internet connection/);
  });
});

describe('reading sources', () => {
  it('turns feeds into plain text and drops scripts and odd links', () => {
    const [a, b] = parseFeed(rss([['One', 'https://a.com/1', NOW], ['Two', 'javascript:alert(1)', NOW]]));
    expect(a).toMatchObject({ title: 'One', url: 'https://a.com/1', body: 'About One & more' });
    expect(b).toBeUndefined();
    const atom = parseFeed(`<feed><entry><title>Paper\n on RAG</title><link href="http://arxiv.org/abs/2612.01234v2" rel="alternate"/><summary>Sum</summary><published>2026-12-28T00:00:00Z</published></entry></feed>`);
    expect(atom[0]).toMatchObject({ title: 'Paper on RAG', url: 'https://arxiv.org/abs/2612.01234v2' });
    expect(articleId(atom[0]!.url)).toBe('arxiv.org/abs/2612.01234');
    expect(parseFeed('<feed></feed>')).toEqual([]);
    expect(() => parseFeed('<html><body>Blocked</body></html>')).toThrow(/new format/);
    expect(plainText('<p>a&nbsp;b</p><p>&#x41;&lt;b&gt;</p>')).toBe('a b\n\nA<b>'.replace('\n\n', '\n'));
  });
  it('says so when a site changes its format', () => {
    for (const s of [...NEWS_SOURCES, ...HACKATHON_SOURCES]) for (const bad of ['<html></html>', '{}', '']) expect(() => s.parse(bad, '2026-12-29'), s.id).toThrow();
  });
  it('reads hackathon dates', () => {
    expect(parseDateRange('Nov 05 - Dec 20, 2026')).toEqual({ start: '2026-11-05', end: '2026-12-20' });
    expect(parseDateRange('Dec 05 - 20, 2026')).toEqual({ start: '2026-12-05', end: '2026-12-20' });
    expect(parseDateRange('Nov 5, 2026 - Jan 10, 2027')).toEqual({ start: '2026-11-05', end: '2027-01-10' });
    expect(parseDateRange('Dec 20 - Jan 10, 2027')).toEqual({ start: '2026-12-20', end: '2027-01-10' });
    expect(parseDateRange('soon')).toBeNull();
  });
  it('chooses 15 without repeats, giving every source its turn', () => {
    const items = (site: string, n: number): NewsItem[] => Array.from({ length: n }, (_, i) => ({ title: `${site} ${i}`, url: `https://${site}.com/${i}`, excerpt: '', body: '', at: new Date('2026-12-29T00:00:00Z'), score: i }));
    const [a, b] = [NEWS_SOURCES[0]!, NEWS_SOURCES[1]!];
    const same = { ...items('a', 1)[0]!, title: 'B 3!', url: 'https://other.com/' };
    const chosen = chooseNews([{ source: a, items: [...items('a', 40), same] }, { source: b, items: items('b', 5) }], new Set(['a.com/39']), new Date('2026-12-29T10:00:00Z'));
    expect(chosen).toHaveLength(15);
    expect(chosen.filter((c) => c.source === b.name).length).toBeGreaterThanOrEqual(2);
    expect(chosen.map((c) => c.item.url)).not.toContain('https://a.com/39');
    const old = { ...same, at: new Date('2026-12-01T00:00:00Z') };
    expect(chooseNews([{ source: a, items: [old] }], new Set(), new Date('2026-12-29T10:00:00Z'))).toEqual([]);
  });
  it('understands YouTube links and nothing else', () => {
    expect(parseYouTube('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLabcdefghijk')).toEqual({ playlist: 'PLabcdefghijk', video: 'dQw4w9WgXcQ' });
    expect(parseYouTube('youtu.be/dQw4w9WgXcQ?t=3')).toEqual({ playlist: '', video: 'dQw4w9WgXcQ' });
    expect(parseYouTube('https://youtube.com/shorts/dQw4w9WgXcQ')!.video).toBe('dQw4w9WgXcQ');
    for (const bad of ['https://evil.com/watch?v=dQw4w9WgXcQ', 'https://youtube.com/', 'x', 'https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ']) expect(parseYouTube(bad)).toBeNull();
  });
});

describe('news every 24 hours', () => {
  const later = (s: ReturnType<typeof start>, hours: number) => { s.clock.now = new Date(s.clock.now.getTime() + hours * 3_600_000); };

  it('updates once, waits a full day, and keeps old editions in the library', async () => {
    const s = start({ fetch: (url) => feeds(asked++ < 20 ? 'New model' : 'Second model')(url) });
    let asked = 0;
    s.settings.update(quiet);
    await s.online.refresh();
    const first = s.asked.length;
    expect(s.news.edition('2026-12-29')!.articles.map((a) => a.title)).toEqual(['New model']);
    expect(s.news.edition('2026-12-29')!.failed.length).toBe(NEWS_SOURCES.length - 1);
    later(s, 23.9);
    await s.online.refresh();
    expect(s.asked).toHaveLength(first);
    asked = 20;
    later(s, 0.2);
    await s.online.refresh();
    expect(s.news.days().map((d) => d.day)).toEqual(['2026-12-30', '2026-12-29']);
    expect(s.news.search('second').map((a) => a.day)).toEqual(['2026-12-30']);
    expect(s.online.newsState().sources.find((x) => x.id === 'arxiv')!.error).toMatch(/503/);
  });

  it('does not count a failure as an update, and tries again after 15 minutes', async () => {
    let up = false;
    const s = start({ fetch: (url) => (up ? feeds()(url) : Promise.reject(new TypeError('fetch failed'))) });
    s.settings.update(quiet);
    await s.online.refresh();
    expect(s.online.newsState().sync).toMatchObject({ succeededAt: null, error: expect.stringMatching(/internet/) });
    const n = s.asked.length;
    later(s, 0.2);
    await s.online.refresh();
    expect(s.asked).toHaveLength(n);
    up = true;
    later(s, 0.1);
    await s.online.refresh();
    expect(s.news.days()).toHaveLength(1);
  });

  it('still updates after the clock is set back', async () => {
    const s = start({ fetch: feeds() });
    s.settings.update(quiet);
    await s.online.refresh();
    const n = s.asked.length;
    later(s, -48);
    await s.online.refresh();
    expect(s.asked.length).toBeGreaterThan(n);
  });

  it('makes one Claude call for the day, without tools, and ignores items it was not given', async () => {
    const s = start({ fetch: feeds() });
    s.settings.update({ hackathonsOn: false });
    await s.online.refresh();
    const edition = s.news.edition('2026-12-29')!;
    expect(edition.summary).toMatch(/quiet day/);
    expect(edition.articles[0]).toMatchObject({ summary: 'A new model is out.' });
    expect(edition.articles[0]!.lessons).toHaveLength(1);
    expect(s.calls()).toHaveLength(1);
    const { args, env } = s.calls()[0]!;
    expect(args[args.indexOf('--tools') + 1]).toBe('');
    expect(env).not.toContain('ANTHROPIC_API_KEY');
    await s.online.refresh();
    expect(s.calls()).toHaveLength(1);
  });

  it('shows the news without a summary when Claude is out of quota, and stops after three tries', async () => {
    const s = start({ fetch: feeds(), mode: 'limit' });
    s.settings.update({ hackathonsOn: false });
    for (let i = 0; i < 6; i++) { await s.online.refresh(); later(s, 0.3); }
    expect(s.news.edition('2026-12-29')!.articles[0]!.summary).toBe('');
    expect(s.updates.get('news-summary').error).toMatch(/reached its limit/);
    expect(s.calls()).toHaveLength(3);
  });

  it('drops long texts after 30 days unless starred or noted', async () => {
    const s = start();
    const long = 'word '.repeat(300);
    const make = (n: number) => ({ source: 'X', item: { title: `T${n}`, url: `https://x.com/${n}`, excerpt: 'short', body: long, at: null, score: 0 } });
    s.news.save([make(1), make(2), make(3)], []);
    s.collections.star('article', 'x.com/1', true);
    s.goTo('2027-02-01');
    s.news.prune(new Set(['x.com/2']));
    expect(['x.com/1', 'x.com/2', 'x.com/3'].map((id) => s.news.article(id).body.length > 0)).toEqual([true, true, false]);
  });

  it('writes nothing once its folder has been closed', async () => {
    let release = () => {};
    const s = start({ fetch: (url) => new Promise((r) => { const old = release; release = () => { old(); r(feeds()(url)); }; }) });
    const run = s.online.refresh();
    s.online.close();
    s.db.close();
    release();
    await expect(run).resolves.toBeUndefined();
  });
});

describe('hackathons and Kaggle', () => {
  const devpost = JSON.stringify({ hackathons: [
    { id: 7, title: 'Agents &amp; Co', url: 'https://agents.devpost.com/', submission_period_dates: 'Dec 01 - Jan 20, 2027', displayed_location: { location: 'Online' }, themes: [{ name: 'Machine Learning/AI' }], prize_amount: '$<span data-currency-value>10,000</span>' },
    { id: 8, title: 'Over', url: 'https://over.devpost.com/', submission_period_dates: 'Nov 01 - 20, 2026', displayed_location: { location: 'Pune' }, themes: [] },
  ] });
  const kaggle = JSON.stringify({ competitions: [{ title: 'Titanic II', url: 'https://www.kaggle.com/competitions/titanic-2', deadline: '2027-02-01T23:59:00Z', enabledDate: '2026-12-01T00:00:00Z', category: 'Featured', reward: '$5,000', userHasEntered: true }] });
  const site = (url: string) => (url.includes('devpost') ? new Response(devpost) : url.includes('kaggle') ? new Response(kaggle) : new Response('', { status: 500 }));

  it('lists open ones, adds ideas once, and marks Kaggle entries as joined', async () => {
    const s = start({ fetch: site });
    s.settings.update({ newsOn: false });
    s.secrets.set('kaggle', 'token-1');
    await s.online.refresh();
    const all = s.hackathons.list();
    expect(all.map((h) => h.title)).toEqual(['Agents & Co', 'Titanic II']);
    expect(all[0]).toMatchObject({ prize: '$10,000', online: true, startsOn: '2026-12-01', endsOn: '2027-01-20', joined: false });
    expect(all[1]).toMatchObject({ joined: true, steps: expect.any(Array) });
    expect(s.hackathons.list().flatMap((h) => h.ideas)).toHaveLength(1);
    expect(s.calls()).toHaveLength(1);
    expect(JSON.stringify(s.calls())).not.toContain('token-1');
  });

  it('counts the update as done when only Kaggle refuses', async () => {
    const s = start({ fetch: (url) => (url.includes('kaggle') ? new Response('', { status: 401 }) : site(url)) });
    s.secrets.set('kaggle', 'old-token');
    await s.online.refresh('hackathons');
    const { sync } = s.online.hackathonState();
    expect(sync.error).toBe('');
    expect(sync.succeededAt).not.toBeNull();
    expect(s.updates.get('kaggle').error).toMatch(/did not accept/);
  });

  it('explains a refused Kaggle token', async () => {
    const s = start({ fetch: () => new Response('', { status: 401 }) });
    await expect(s.online.kaggle('bad')).rejects.toThrow(/did not accept/);
  });
});

describe('leetcode sync', () => {
  it('asks once at a time and at most every 30 minutes, and says when it fails', async () => {
    let n = 0;
    const s = start({ leetSync: async ({ user }) => { n++; if (user === 'nobody') throw new Error('No such user.'); return [{ titleSlug: 'two-sum', title: 'Two Sum', timestamp: '1798500000' }]; } });
    s.settings.update({ ...quiet, newsOn: false, leetcodeUser: 'me' });
    await Promise.all([s.online.refresh(), s.online.refresh()]);
    await s.online.refresh();
    expect(n).toBe(1);
    expect(s.leetcode.solved().map((x) => x.slug)).toEqual(['two-sum']);
    s.settings.update({ leetcodeUser: 'nobody' });
    await s.online.refresh('leetcode');
    expect(s.online.leetState().sync.error).toBe('No such user.');
  });
});

describe('secrets', () => {
  it('are stored locked, and forgotten when removed', () => {
    const s = start();
    s.secrets.set('leetcode', 'cookie-value');
    expect(readFileSync(join(s.dir, 'secrets.json'), 'utf8')).not.toContain('cookie-value');
    expect(s.secrets.get('leetcode')).toBe('cookie-value');
    s.secrets.set('leetcode', null);
    expect(s.secrets.has('leetcode')).toBe(false);
    const none = new Secrets(join(tempDir(), 's.json'), { available: () => false, encrypt: Buffer.from, decrypt: String });
    expect(() => none.set('kaggle', 'x')).toThrow(/did not save/);
  });
});

describe('courses from YouTube', () => {
  const feed = `<feed><title>Zero to hero</title><entry><yt:videoId>aaaaaaaaaaa</yt:videoId><title>One</title></entry><entry><yt:videoId>bbbbbbbbbbb</yt:videoId><title>Two</title></entry></feed>`;
  const site = (url: string) => (url.includes('/feeds/') ? new Response(feed) : new Response(JSON.stringify({ title: `Title of ${decodeURIComponent(url).slice(-11)}` })));

  it('adds a playlist, then the rest of it when the player reports it', async () => {
    const s = start({ fetch: site });
    const id = await s.online.addCourse({ title: '', links: 'https://www.youtube.com/playlist?list=PLabcdefghijk' });
    expect(s.courses.get(id)).toMatchObject({ playlist: 'PLabcdefghijk', videos: [{ title: 'One' }, { title: 'Two' }] });
    s.courses.watched(id, 'bbbbbbbbbbb', true);
    await s.online.setPlaylist(id, ['aaaaaaaaaaa', 'ccccccccccc', 'bbbbbbbbbbb']);
    expect(s.courses.get(id).videos).toMatchObject([{ title: 'One' }, { title: 'Title of ccccccccccc' }, { title: 'Two', watched: true }]);
  });

  it('builds a course from single videos, and refuses other links', async () => {
    const s = start({ fetch: site });
    const id = await s.online.addCourse({ title: 'Mine', links: 'https://youtu.be/aaaaaaaaaaa\nhttps://youtu.be/bbbbbbbbbbb' });
    expect(s.courses.get(id)).toMatchObject({ title: 'Mine', playlist: '', videos: [{ id: 'aaaaaaaaaaa' }, { id: 'bbbbbbbbbbb' }] });
    await expect(s.online.addCourse({ title: '', links: 'https://vimeo.com/1' })).rejects.toThrow(/YouTube links/);
  });
});

// Windows cannot start a script as a program, so the stand-in for Claude Code runs elsewhere only.
describe('Claude', () => {
  it('streams a reply, reads only its folder, and remembers the chat', async () => {
    const s = start();
    s.applications.save({ platformId: 1, company: 'Acme', role: 'AI', status: 'applied', appliedOn: null, location: '', link: '', contact: 'priya@example.com', nextStep: '', nextStepOn: null, notes: '' });
    const { chat, message } = await s.online.assistant.send({ text: 'What matters in chunking?', place: { screen: 'lesson', id: RAG } });
    expect(message).toEqual({ role: 'claude', agent: 'claude', text: 'Chunk size matters.', added: [] });
    expect(s.events.filter((e) => e.type === 'chat').map((e) => e.delta).join('')).toBe('Chunk size matters.');
    expect(s.events).toContainEqual({ type: 'chat-tool', chat, text: 'Reading plan.md' });
    expect(s.claude.usage?.percent).toBe(31);
    const { args, cwd } = s.calls()[0]!;
    expect(args).toEqual(expect.arrayContaining(['--restricted', '--strict-mcp-config', '--no-session-persistence']));
    expect(args[args.indexOf('--tools') + 1]).toBe('Read,Glob,Grep');
    expect(cwd).toBe(join(s.db.dir, 'claude'));
    const all = readdirSync(cwd).map((f) => readFileSync(join(cwd, f), 'utf8')).join('\n');
    expect(all).toContain('Acme');
    expect(all).not.toContain('priya@example.com');
    expect(readFileSync(join(cwd, 'on-screen.md'), 'utf8')).toContain('# Lesson:');
    await s.online.assistant.send({ chat, text: 'And overlap?', place: { screen: 'today', id: '' } });
    expect(s.calls()[1]!.prompt).toContain('What matters in chunking?');
    expect(s.online.assistant.messages(chat)).toHaveLength(4);
    s.settings.update({ claudeJobs: false, claudeNotes: false });
    await s.online.assistant.send({ text: 'x', place: { screen: 'today', id: '' } });
    expect(existsSync(join(cwd, 'applications.md'))).toBe(false);
    expect(s.calls()[2]!.args).not.toContain(join(s.db.dir, 'notes'));
  });

  it('adds the problems it was asked for, and leaves out broken ones', async () => {
    const s = start();
    const { message } = await s.online.assistant.send({ text: 'Please write problems on chunking', place: { screen: 'lesson', id: RAG } });
    expect(message.added).toHaveLength(2);
    expect(message.text).toBe('Chunk size matters.\n\nAdded 2 problems to Practice. 1 left out, because it was incomplete or already there.');
    expect(content().question(message.added[0]!)).toMatchObject({ origin: 'claude', lessons: [RAG], prompt: expect.stringContaining('```python\nx = 1\n```') });
    const dir = s.exercises.prepare(message.added[1]!);
    const python = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
    if (python) {
      expect(spawnSync(python, ['check.py'], { cwd: dir }).status).toBe(1);
      expect(s.exercises.collect()).toEqual([]);
      writeFileSync(join(dir, 'submission.py'), 'def chunk(xs, n):\n    return [xs[i:i + n] for i in range(0, len(xs), n)]\n');
      expect(spawnSync(python, ['check.py'], { cwd: dir }).status).toBe(0);
      expect(s.exercises.collect()).toEqual([message.added[1]]);
    }
  });

  it('writes problems from the form', async () => {
    const s = start();
    const ask = () => s.online.assistant.writeProblems({ about: 'caching', kind: 'any', level: 0, count: 1 }, new AbortController().signal);
    expect((await ask()).added).toHaveLength(1);
    await expect(ask()).rejects.toThrow(/already have/);
  });

  it('says what is wrong in plain words', async () => {
    const said: Record<string, RegExp> = { limit: /reached its limit/, 'signed-out': /not signed in/, old: /claude update/, silent: /without a reply/ };
    for (const [mode, words] of Object.entries(said)) await expect(start({ mode }).online.assistant.send({ text: 'x', place: { screen: 'today', id: '' } })).rejects.toThrow(words);
    await expect(start({ mode: 'malformed' }).online.assistant.writeProblems({ about: 'x', kind: 'any', level: 0, count: 1 }, new AbortController().signal)).rejects.toThrow(/incomplete/);
    expect(await start({ mode: 'pays-per-use' }).claude.status()).toMatchObject({ state: 'signed-out', message: expect.stringMatching(/API key.*\/login managed key/) });
    // A key in Claude Code's own settings would win over the plan and be charged, so those settings are not read.
    expect(await start({ mode: 'key-in-settings' }).claude.status()).toMatchObject({ state: 'ready', plan: 'Pro' });
    expect(await start().claude.status()).toMatchObject({ state: 'ready', plan: 'Pro', version: '2.1.358' });
    expect(JSON.stringify(await start().claude.status())).not.toContain('someone@');
  });

  it('stops at once, and answers again afterwards', async () => {
    const s = start({ mode: 'slow' });
    const from = Date.now();
    const reply = s.online.assistant.send({ text: 'x', place: { screen: 'today', id: '' } });
    setTimeout(() => s.online.assistant.stop(), 150);
    await expect(reply).rejects.toThrow('Stopped.');
    expect(Date.now() - from).toBeLessThan(3000);
    expect(s.online.assistant.chats()).toEqual([]);
  });
});

it('finds Claude Code where its installers put it, and drops paid-API settings', () => {
  const at = (path: string) => (p: string) => p.replaceAll('/', '\\') === path;
  const env = { USERPROFILE: 'C:\\Users\\a', APPDATA: 'C:\\Users\\a\\AppData\\Roaming', PATH: 'C:\\Tools;relative' };
  expect(findClaude(env, at('C:\\Users\\a\\.local\\bin\\claude.exe'), true)).toBeTruthy();
  expect(findClaude(env, at('C:\\Tools\\claude.exe'), true)).toBeTruthy();
  expect(findClaude(env, () => false, true)).toBeNull();
  expect(cleanEnv({ ANTHROPIC_API_KEY: 'x', ANTHROPIC_BASE_URL: 'x', CLAUDE_CODE_USE_BEDROCK: '1', CLAUDE_CODE_OAUTH_TOKEN: 'plan', PATH: 'p' })).toEqual({ CLAUDE_CODE_OAUTH_TOKEN: 'plan', PATH: 'p' });
});

it('never shows a half-written problem block', () => {
  expect(extractProblems('Here.\n\n```cobalt-problems\n[{"title": "x"')).toEqual({ text: 'Here.', found: [null] });
  expect(extractProblems('Plain ```code``` stays')).toEqual({ text: 'Plain ```code``` stays', found: [] });
});
