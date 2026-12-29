/** Stands in for the server's own network library, so it can reach LeetCode and nowhere else. */
const guarded = (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.protocol !== 'https:' || url.hostname !== 'leetcode.com') return Promise.reject(new Error('Only leetcode.com is allowed.'));
  return fetch(input, { ...init, signal: AbortSignal.timeout(15_000) });
};
export default guarded;
export { guarded as fetch };
export const { Headers, Request, Response } = globalThis;
