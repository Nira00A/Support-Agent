import { XMLParser } from 'fast-xml-parser';
import { addDays, localDay, type Day } from '../../shared/dates.ts';
import type { Listing } from './hackathons.ts';

/** Everything here reads text written by strangers, so it only ever produces plain strings. */

export interface NewsItem { title: string; url: string; excerpt: string; body: string; at: Date | null; score: number }
export interface NewsSource { id: string; name: string; url: (now: Date) => string; parse: (text: string) => NewsItem[]; /** The most it may give one edition before the rest have had a turn. */ share: number }
export interface HackathonSource { id: string; name: string; request: { url: string; method?: 'POST'; headers?: Record<string, string>; body?: string }; parse: (text: string, today: Day) => Listing[] }

const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', processEntities: true, htmlEntities: true, isArray: (name) => ['item', 'entry', 'link', 'category'].includes(name) });
type Node = Record<string, unknown>;
const asText = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : v && typeof v === 'object' && '#text' in v ? asText((v as Node)['#text']) : '');
const list = (v: unknown): Node[] => (Array.isArray(v) ? v.filter((x): x is Node => typeof x === 'object' && x !== null) : []);
const at = (v: unknown, ...path: string[]): unknown => path.reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Node)[k] : undefined), v);

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", mdash: ',', ndash: '-', hellip: '…', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”' };

/** HTML as paragraphs of plain text. */
export function plainText(html: string): string {
  return html
    .replace(/<(script|style|svg|noscript)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(?:\/p|br\s*\/?|\/h\d|\/li|\/div|\/tr)>/gi, '\n')
    .replace(/<\/?(?:span|a|b|i|em|strong|code|u|sup|sub|mark)\b[^>]*>/gi, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (whole, name: string) => {
      const key = name.toLowerCase();
      if (key in ENTITIES) return ENTITIES[key]!;
      const code = key.startsWith('#x') ? parseInt(key.slice(2), 16) : key.startsWith('#') ? Number(key.slice(1)) : NaN;
      return Number.isInteger(code) && code > 31 && code < 0x110000 ? String.fromCodePoint(code) : whole;
    })
    .replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n\n').trim();
}

const short = (text: string, max = 420) => { const t = text.replace(/\s+/g, ' ').trim(); return t.length <= max ? t : `${t.slice(0, max).replace(/\s\S*$/, '')}…`; };
const date = (v: unknown): Date | null => { const d = new Date(asText(v)); return Number.isNaN(d.getTime()) ? null : d; };

/** Only web addresses get through, so nothing else can ever be opened from a list. */
function webUrl(url: string, base?: string): string {
  try { const u = new URL(url, base); return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : ''; } catch { return ''; }
}

function item(title: unknown, url: string, body: string, when: unknown, score = 0): NewsItem[] {
  const t = short(plainText(asText(title)), 240);
  const text = plainText(body).slice(0, 60_000);
  return t && url ? [{ title: t, url, excerpt: short(text), body: text, at: date(when), score }] : [];
}

/** RSS and Atom, which every blog here uses. */
export function parseFeed(text: string): NewsItem[] {
  const doc = xml.parse(text) as Node;
  const items = list(at(doc, 'rss', 'channel', 'item'));
  if (items.length) return items.flatMap((i) => item(i['title'], webUrl(asText(Array.isArray(i['link']) ? i['link'][0] : i['link'])), asText(i['content:encoded']) || asText(i['description']), i['pubDate']));
  const entries = list(at(doc, 'feed', 'entry'));
  if (!entries.length && !at(doc, 'rss', 'channel') && !('feed' in doc)) throw new Error('The feed has a new format.');
  return entries.flatMap((e) => {
    const link = (Array.isArray(e['link']) ? e['link'] as Node[] : []).find((l) => !l['@rel'] || l['@rel'] === 'alternate');
    return item(e['title'], webUrl(asText(link?.['@href'])).replace(/^http:\/\/arxiv/, 'https://arxiv'), asText(e['summary']) || asText(e['content']), e['published'] ?? e['updated']);
  });
}

function parseJson(text: string): unknown { try { return JSON.parse(text); } catch { throw new Error('The site has a new format.'); } }

export const NEWS_SOURCES: readonly NewsSource[] = [
  { id: 'anthropic', name: 'Anthropic', share: 2, url: () => 'https://www.anthropic.com/news', parse: parseAnthropic },
  { id: 'openai', name: 'OpenAI', share: 2, url: () => 'https://openai.com/news/rss.xml', parse: parseFeed },
  { id: 'deepmind', name: 'Google DeepMind', share: 2, url: () => 'https://deepmind.google/blog/rss.xml', parse: parseFeed },
  { id: 'papers', name: 'Hugging Face papers', share: 3, url: () => 'https://huggingface.co/api/daily_papers?limit=30', parse: (text) => {
    const rows = parseJson(text);
    if (!Array.isArray(rows)) throw new Error('The site has a new format.');
    return list(rows).flatMap((r) => item(at(r, 'paper', 'title') ?? r['title'], `https://huggingface.co/papers/${encodeURIComponent(asText(at(r, 'paper', 'id')))}`, asText(at(r, 'paper', 'summary') ?? r['summary']), r['publishedAt'], Number(at(r, 'paper', 'upvotes')) || 0))
      .filter((i) => !i.url.endsWith('/papers/'));
  } },
  { id: 'hacker-news', name: 'Hacker News', share: 3, url: (now) => {
    const since = Math.floor(now.getTime() / 1000) - 2 * 86_400;
    return `https://hn.algolia.com/api/v1/search?tags=story&hitsPerPage=40&query=${encodeURIComponent('AI LLM Claude GPT agent model')}&optionalWords=${encodeURIComponent('AI LLM Claude GPT agent model')}&numericFilters=${encodeURIComponent(`created_at_i>${since},points>40`)}`;
  }, parse: (text) => {
    const hits = at(parseJson(text), 'hits');
    if (!Array.isArray(hits)) throw new Error('The site has a new format.');
    return list(hits).flatMap((h) => item(h['title'], webUrl(asText(h['url'])) || `https://news.ycombinator.com/item?id=${encodeURIComponent(asText(h['objectID']))}`, asText(h['story_text']), h['created_at'], Number(h['points']) || 0));
  } },
  { id: 'hf-blog', name: 'Hugging Face blog', share: 2, url: () => 'https://huggingface.co/blog/feed.xml', parse: parseFeed },
  { id: 'arxiv', name: 'arXiv', share: 2, url: () => 'https://export.arxiv.org/api/query?search_query=%28cat:cs.CL+OR+cat:cs.LG+OR+cat:cs.AI%29+AND+%28abs:%22language+model%22+OR+abs:agent%29&sortBy=submittedDate&sortOrder=descending&max_results=30', parse: parseFeed },
];

/** Anthropic has no feed. Its news page lists each post as a link holding a date and a title. */
function parseAnthropic(html: string): NewsItem[] {
  const found = new Map<string, NewsItem>();
  for (const [, path, inner = ''] of html.matchAll(/<a\b[^>]*href="(\/news\/[\w-]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const when = plainText(inner).match(/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2}, \d{4}\b/)?.[0];
    const heading = inner.match(/<(?:h\d|span)\b[^>]*class="[^"]*(?:title|headline)[^"]*"[^>]*>([\s\S]*?)<\/(?:h\d|span)>/i)?.[1] ?? inner.match(/<h\d\b[^>]*>([\s\S]*?)<\/h\d>/i)?.[1];
    const about = inner.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1] ?? '';
    if (when && heading && !found.has(path!)) for (const i of item(heading, `https://www.anthropic.com${path}`, about, when)) found.set(path!, i);
  }
  if (found.size === 0) throw new Error('The page has a new format.');
  return [...found.values()];
}

/** The best 15 without repeats: every source has its share first, then the freshest fill what is left. */
export function chooseNews(found: readonly { source: NewsSource; items: readonly NewsItem[] }[], known: ReadonlySet<string>, now: Date, count = 15): { source: string; item: NewsItem }[] {
  const seen = new Set<string>();
  const oldest = now.getTime() - 7 * 86_400_000;
  const key = (i: NewsItem) => i.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const ranked = found.map(({ source, items }) => ({
    source, items: items.filter((i) => (i.at?.getTime() ?? now.getTime()) >= oldest && !known.has(articleId(i.url)))
      .sort((a, b) => b.score - a.score || (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0)),
  }));
  const chosen: { source: string; item: NewsItem }[] = [];
  const take = (source: string, i: NewsItem) => {
    if (chosen.length >= count || seen.has(key(i)) || seen.has(i.url)) return false;
    seen.add(key(i)).add(i.url);
    return chosen.push({ source, item: i }) > 0;
  };
  for (const { source, items } of ranked) { let left = source.share; for (const i of items) if (left > 0 && take(source.name, i)) left--; }
  for (const { source, i } of ranked.flatMap(({ source, items }) => items.map((i) => ({ source: source.name, i }))).sort((a, b) => (b.i.at?.getTime() ?? 0) - (a.i.at?.getTime() ?? 0))) take(source, i);
  return chosen;
}

/** The same address always gives the same id, whatever is added for tracking. */
export function articleId(url: string): string {
  const u = new URL(url);
  const id = u.searchParams.get('id');
  return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/$/, '').replace(/(\/abs\/[\d.]+)v\d+$/, '$1')}${id ? `/${id}` : ''}`.replace(/[^\w./-]/g, '-').slice(0, 250);
}

// ---------- Hackathons ----------

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const iso = (year: number, month: string, day: string): Day => `${year}-${String(MONTHS.indexOf(month.slice(0, 3).toLowerCase()) + 1).padStart(2, '0')}-${day.padStart(2, '0')}`;

/** Reads "Nov 05 - Dec 20, 2026", "Dec 05 - 20, 2026", "Nov 05, 2026 - Jan 10, 2027" and "Dec 20, 2026". */
export function parseDateRange(text: string): { start: Day; end: Day } | null {
  const m = text.match(/([A-Z][a-z]{2})[a-z]* (\d{1,2})(?:, (\d{4}))?(?:\s*[-–]\s*(?:([A-Z][a-z]{2})[a-z]* )?(\d{1,2}), (\d{4}))?/);
  if (!m) return null;
  const [, m1 = '', d1 = '', y1, m2, d2, y2] = m;
  if (!d2) return y1 ? { start: iso(Number(y1), m1, d1), end: iso(Number(y1), m1, d1) } : null;
  const end = iso(Number(y2), m2 ?? m1, d2);
  let start = iso(Number(y1 ?? y2), m1, d1);
  if (start > end) start = iso(Number(y2) - 1, m1, d1);
  return { start, end };
}

const dayOf = (v: unknown): Day | null => { const d = date(v); return d && localDay(d); };
const words = (v: unknown, max = 200) => short(plainText(asText(v)), max);

function listing(l: Omit<Listing, 'id' | 'site'> & { key: string }, site: string, today: Day): Listing[] {
  const { key, ...rest } = l;
  const valid = rest.title && rest.url && rest.endsOn >= today && rest.endsOn <= addDays(today, 400) && (!rest.startsOn || rest.startsOn <= rest.endsOn);
  return valid ? [{ id: `${site.toLowerCase()}/${key.replace(/[^\w-]/g, '-')}`, site, ...rest }] : [];
}

export const HACKATHON_SOURCES: readonly HackathonSource[] = [
  { id: 'devpost', name: 'Devpost', request: { url: 'https://devpost.com/api/hackathons?status[]=open&status[]=upcoming&themes[]=Machine%20Learning%2FAI&order_by=deadline' }, parse: (text, today) => {
    const rows = at(parseJson(text), 'hackathons');
    if (!Array.isArray(rows)) throw new Error('The site has a new format.');
    return list(rows).flatMap((h) => {
      const range = parseDateRange(asText(h['submission_period_dates']));
      const place = words(at(h, 'displayed_location', 'location'));
      return range ? listing({ key: asText(h['id']), title: words(h['title']), url: webUrl(asText(h['url'])), startsOn: range.start, endsOn: range.end, place: /online/i.test(place) ? '' : place, online: /online/i.test(place), themes: list(h['themes']).map((t) => words(t['name'], 40)).slice(0, 6), prize: words(h['prize_amount'], 60) }, 'Devpost', today) : [];
    });
  } },
  { id: 'devfolio', name: 'Devfolio', request: { url: 'https://api.devfolio.co/api/search/hackathons', method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'application_open', from: 0, size: 40 }) }, parse: (text, today) => {
    const rows = at(parseJson(text), 'hits', 'hits');
    if (!Array.isArray(rows)) throw new Error('The site has a new format.');
    return list(rows).flatMap((r) => {
      const h = r['_source'];
      const slug = asText(at(h, 'slug'));
      const ends = dayOf(at(h, 'ends_at'));
      return ends && /^[\w-]+$/.test(slug) ? listing({ key: slug, title: words(at(h, 'name')), url: `https://${slug}.devfolio.co/`, startsOn: dayOf(at(h, 'starts_at')), endsOn: ends, place: words(at(h, 'location')), online: at(h, 'is_online') === true, themes: list(at(h, 'themes')).map((t) => words(t['name'] ?? at(t, 'theme', 'name'), 40)).filter(Boolean).slice(0, 6), prize: '' }, 'Devfolio', today) : [];
    });
  } },
  { id: 'unstop', name: 'Unstop', request: { url: 'https://unstop.com/api/public/opportunity/search-result?opportunity=hackathons&per_page=30&oppstatus=open' }, parse: (text, today) => {
    const rows = at(parseJson(text), 'data', 'data');
    if (!Array.isArray(rows)) throw new Error('The site has a new format.');
    return list(rows).flatMap((h) => {
      const ends = dayOf(at(h, 'regnRequirements', 'end_regn_dt')) ?? dayOf(h['end_date']);
      const online = asText(h['region']) === 'online';
      const prize = list(h['prizes']).map((p) => Number(p['cash']) || 0).reduce((a, b) => a + b, 0);
      return ends ? listing({ key: asText(h['id']), title: words(h['title']), url: webUrl(asText(h['public_url']), 'https://unstop.com/'), startsOn: dayOf(at(h, 'regnRequirements', 'start_regn_dt')), endsOn: ends, place: online ? '' : words(at(h, 'address_with_country_logo', 'city')), online, themes: list(h['filters']).filter((f) => asText(f['type']) === 'category').map((f) => words(f['name'], 40)).slice(0, 6), prize: prize ? `₹${prize.toLocaleString('en-IN')}` : '' }, 'Unstop', today) : [];
    });
  } },
];

/** Kaggle's own interface, with the owner's token. */
export function kaggleRequest(token: string, entered: boolean) {
  return {
    url: 'https://api.kaggle.com/v1/competitions.CompetitionApiService/ListCompetitions', method: 'POST' as const,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ group: entered ? 'COMPETITION_LIST_TAB_ENTERED' : 'COMPETITION_LIST_TAB_GENERAL', pageSize: 40 }),
  };
}

export function parseKaggle(text: string, today: Day): { listing: Listing; entered: boolean }[] {
  const rows = at(parseJson(text), 'competitions') ?? [];
  if (!Array.isArray(rows)) throw new Error('The site has a new format.');
  return list(rows).flatMap((c) => {
    const ends = dayOf(c['deadline']);
    const url = webUrl(asText(c['url']) || `https://www.kaggle.com/competitions/${asText(c['ref'])}`, 'https://www.kaggle.com/');
    const made = ends ? listing({ key: url.split('/').pop() ?? '', title: words(c['title']), url, startsOn: dayOf(c['enabledDate']), endsOn: ends, place: '', online: true, themes: [words(c['category'], 40)].filter(Boolean), prize: words(c['reward'], 60) }, 'Kaggle', today) : [];
    return made.map((l) => ({ listing: l, entered: c['userHasEntered'] === true }));
  });
}

// ---------- YouTube ----------

/** A playlist id, a video id or both, from any usual YouTube address. */
export function parseYouTube(link: string): { playlist: string; video: string } | null {
  let url: URL;
  try { url = new URL(/^https?:/i.test(link.trim()) ? link.trim() : `https://${link.trim()}`); } catch { return null; }
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  if (!['youtube.com', 'youtu.be', 'youtube-nocookie.com'].includes(host)) return null;
  const parts = url.pathname.split('/').filter(Boolean);
  const video = host === 'youtu.be' ? parts[0] : url.searchParams.get('v') ?? (['embed', 'shorts', 'live'].includes(parts[0] ?? '') ? parts[1] : undefined);
  const playlist = url.searchParams.get('list');
  const found = { playlist: playlist && /^[\w-]{10,64}$/.test(playlist) && !/^(RD|WL|LL)/.test(playlist) ? playlist : '', video: video && /^[\w-]{11}$/.test(video) ? video : '' };
  return found.playlist || found.video ? found : null;
}

export function parsePlaylistFeed(text: string): { title: string; videos: { id: string; title: string }[] } {
  const feed = (xml.parse(text) as Node)['feed'];
  if (!feed) throw new Error('YouTube has a new format.');
  return { title: words(at(feed, 'title')), videos: list(at(feed, 'entry')).map((e) => ({ id: asText(e['yt:videoId']), title: words(e['title']) })).filter((v) => /^[\w-]{11}$/.test(v.id)) };
}
