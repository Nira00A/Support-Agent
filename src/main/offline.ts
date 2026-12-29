import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Fetch } from './services/fetcher.ts';

/** Answers from saved files named after the site, or fails as if there were no internet. For tests. */
export const offlineFetch = (dir: string): Fetch => async (url) => {
  const { hostname, pathname } = new URL(url);
  const file = [`${hostname}${pathname.replace(/\//g, '_')}`, hostname].map((name) => join(dir, name)).find((f) => dir && existsSync(f));
  if (!file) throw new TypeError('fetch failed');
  return new Response(readFileSync(file));
};
