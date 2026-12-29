export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT = 10_000;

/** The only sites the app itself may contact. LeetCode runs in a process of its own with its own rule. */
export const FETCH_HOSTS: ReadonlySet<string> = new Set([
  'export.arxiv.org', 'huggingface.co', 'hn.algolia.com', 'openai.com', 'deepmind.google', 'www.anthropic.com',
  'devpost.com', 'unstop.com', 'api.devfolio.co', 'mlh.io', 'www.mlh.com', 'api.kaggle.com', 'www.youtube.com',
]);

export const mayFetch = (url: string): boolean => {
  try { const u = new URL(url); return u.protocol === 'https:' && u.port === '' && !u.username && FETCH_HOSTS.has(u.hostname); } catch { return false; }
};

/** The app's one way out: https, listed sites, 5 MB and 10 seconds at most. */
export class Fetcher {
  readonly #fetch: Fetch;
  readonly #timeout: number;
  constructor(fetch: Fetch, timeout = TIMEOUT) { this.#fetch = fetch; this.#timeout = timeout; }

  async text(url: string, options: { method?: 'POST'; headers?: Record<string, string>; body?: string; signal?: AbortSignal | undefined } = {}): Promise<string> {
    if (!mayFetch(url)) throw new Error('That site is not on the list Cobalt may contact.');
    const limit = AbortSignal.timeout(this.#timeout);
    const signal = options.signal ? AbortSignal.any([options.signal, limit]) : limit;
    let response: Response;
    try {
      response = await this.#fetch(url, { method: options.method ?? 'GET', credentials: 'omit', redirect: 'follow', signal, headers: { 'User-Agent': 'Cobalt desktop app', ...options.headers }, ...(options.body === undefined ? {} : { body: options.body }) });
      if (response.url && !mayFetch(response.url)) throw new Error('The site sent Cobalt to an address it may not contact.');
      if (!response.ok) throw new HttpError(response.status);
      return await readLimited(response);
    } catch (error) {
      if (options.signal?.aborted) throw new Error('Cancelled.');
      if (limit.aborted) throw new Error('The site took too long to answer.');
      if (error instanceof TypeError || (error instanceof Error && error.message.startsWith('net::'))) throw new Error('Could not reach the site. Check your internet connection.');
      throw error;
    }
  }
}

export class HttpError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(status === 401 || status === 403 ? 'The site refused the request.' : status === 429 ? 'The site asked Cobalt to slow down.' : `The site answered with error ${status}.`);
    this.status = status;
  }
}

async function readLimited(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) { await reader.cancel(); throw new Error('The site sent more than 5 MB.'); }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}
