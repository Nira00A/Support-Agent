import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { addDays, localDay } from '../../src/shared/dates.ts';

const DAY = 86_400_000;
const PLAYLIST = 'PLcobalt0123456789';
export const VIDEOS = ['aaaaaaaaaa1', 'aaaaaaaaaa2', 'aaaaaaaaaa3'];
export const PLAYLIST_LINK = `https://www.youtube.com/playlist?list=${PLAYLIST}`;

/** A small copy of every site Cobalt reads, with dates near today. The words are made up for tests. */
export function writeWeb(dir: string): string {
  mkdirSync(dir, { recursive: true });
  const now = Date.now();
  const save = (name: string, body: unknown) => writeFileSync(join(dir, name), typeof body === 'string' ? body : JSON.stringify(body));
  const rss = (items: [string, string, string][]) => `<?xml version="1.0"?><rss version="2.0"><channel><title>Feed</title>${items.map(([title, url, text], i) => `<item><title>${title}</title><link>${url}</link><description><![CDATA[${text}]]></description><pubDate>${new Date(now - i * DAY).toUTCString()}</pubDate></item>`).join('')}</channel></rss>`;
  const ago = (days: number) => new Date(now - days * DAY).toISOString();
  const day = (n: number) => addDays(localDay(), n);
  const long = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });

  save('openai.com_news_rss.xml', rss([['Sample: a smaller model for long tasks', 'https://openai.com/index/sample-small', '<p>A test story about a model that keeps its place in long tasks.</p>'], ['Sample: tool calls with less waiting', 'https://openai.com/index/sample-tools', '<p>A test story about running tool calls side by side.</p>']]));
  save('deepmind.google_blog_rss.xml', rss([['Sample: planning with search', 'https://deepmind.google/blog/sample-planning', '<p>A test story about search inside a planner.</p>']]));
  save('huggingface.co_blog_feed.xml', rss([['Sample: serving embeddings on one GPU', 'https://huggingface.co/blog/sample-embeddings', '<p>A test story about batching embedding requests.</p>']]));
  save('huggingface.co_api_daily_papers', [{ paper: { id: '2612.00001', title: 'Sample: retrieval that knows when to stop', summary: 'A test abstract about ending retrieval early when the answer is already supported.', upvotes: 120 }, publishedAt: ago(1) }]);
  save('hn.algolia.com', { hits: [{ objectID: '1', title: 'Sample: what we learned running agents for a year', url: 'https://example.com/agents-year', points: 410, created_at: ago(1), story_text: null }] });
  save('export.arxiv.org', `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Sample: judging long answers</title><link href="http://arxiv.org/abs/2612.00002v1" rel="alternate"/><summary>A test abstract about graders that disagree.</summary><published>${ago(1)}</published></entry></feed>`);

  const event = (id: number, title: string, from: number, to: number, place: string, themes: string[], prize: string) => ({ id, title, url: `https://sample-${id}.devpost.com/`, submission_period_dates: `${long(day(from))} - ${long(day(to))}`, displayed_location: { location: place }, themes: themes.map((name) => ({ name })), prize_amount: prize });
  save('devpost.com', { hackathons: [event(1, 'Sample Agents Challenge', -4, 9, 'Online', ['Machine Learning/AI', 'Productivity'], '$20,000'), event(2, 'Sample Voice Hack', 3, 24, 'Online', ['Machine Learning/AI'], '$5,000'), event(3, 'Sample City Build', 12, 14, 'Bengaluru', ['Machine Learning/AI', 'Health'], '')] });
  save('unstop.com', { data: { data: [{ id: 50, title: 'Sample GenAI Sprint', public_url: 'hackathons/sample-genai-50', region: 'online', regnRequirements: { start_regn_dt: ago(5), end_regn_dt: new Date(now + 18 * DAY).toISOString() }, prizes: [{ cash: 100000 }], filters: [{ type: 'category', name: 'Artificial Intelligence' }] }] } });

  save('www.youtube.com_feeds_videos.xml', `<?xml version="1.0"?><feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns="http://www.w3.org/2005/Atom"><title>Sample: Transformers in three parts</title>${VIDEOS.map((id, i) => `<entry><yt:videoId>${id}</yt:videoId><title>Part ${i + 1}: ${['Tokens', 'Attention', 'Training'][i]}</title></entry>`).join('')}</feed>`);
  save('www.youtube.com_oembed', { title: 'Sample: Transformers in three parts' });

  save('leetcode.com_graphql', { data: { recentAcSubmissionList: [{ id: '1', title: 'Two Sum', titleSlug: 'two-sum', time: '1 day', timestamp: String(Math.floor(now / 1000) - 86_400), statusDisplay: 'Accepted', lang: 'python3' }, { id: '2', title: 'Valid Anagram', titleSlug: 'valid-anagram', time: '2 days', timestamp: String(Math.floor(now / 1000) - 2 * 86_400), statusDisplay: 'Accepted', lang: 'python3' }] } });
  save('leetcode.com', '<html></html>');
  return dir;
}

/** Uses the stand-in for Claude Code, so no test ever spends a real call. */
export const withFakeClaude = (dir: string, env: Record<string, string>): Record<string, string> => ({ ...env, COBALT_CLAUDE: resolve('tests/fixtures/claude/fake-claude.mjs'), FAKE_LOG: join(dir, 'claude.jsonl') });

/** Speaks the way YouTube's player does: quiet until it is told that somebody listens, then a time every moment. */
export const PLAYER = `<!doctype html><body>player<script>
let at = Number(new URLSearchParams(location.search).get('start') || 0), playing = false, heard = false;
const video = location.pathname.split('/').pop();
document.body.append(' of ' + video);
const say = (info) => heard && parent.postMessage(JSON.stringify({ event: 'infoDelivery', info }), '*');
const all = () => say({ currentTime: at, duration: 600, playerState: playing ? 1 : 2, videoData: { video_id: video }, playlist: ${JSON.stringify(VIDEOS)} });
addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.event === 'listening') { heard = true; all(); }
  if (m.func === 'seekTo') { at = m.args[0]; all(); }
  if (m.func === 'playVideo') { playing = true; all(); }
});
document.body.onclick = () => { playing = !playing; at += 65; document.body.dataset.at = at; all(); };
</script></body>`;
