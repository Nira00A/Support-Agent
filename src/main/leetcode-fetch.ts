import { offlineFetch } from './offline.ts';

/** Set only by tests, to a folder of saved replies. */
const replies = process.env['COBALT_REPLIES'];

/** Stands in for the server's own network library, so it can reach LeetCode and nowhere else. */
const guarded = (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.protocol !== 'https:' || url.hostname !== 'leetcode.com') return Promise.reject(new Error('Only leetcode.com is allowed.'));
  if (replies !== undefined) return offlineFetch(replies)(url.href, {});
  return fetch(input, { ...init, signal: AbortSignal.timeout(15_000) });
};
export default guarded;
export { guarded as fetch };
export const { Headers, Request, Response } = globalThis;
