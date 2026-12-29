/**
 * Runs the LeetCode MCP server in a process of its own. Such a process has no standard input, so
 * messages arrive through Electron's port and are handed to the server as if they were typed.
 */
import { PassThrough } from 'node:stream';

const port = process.parentPort;
const input = new PassThrough();
Object.defineProperty(process, 'stdin', { value: input });
port.on('message', ({ data }: { data: unknown }) => { if (typeof data === 'string') input.write(data); });
process.stdout.write = ((chunk: string | Uint8Array, ...rest: unknown[]) => {
  port.postMessage(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8'));
  const done = rest.find((r) => typeof r === 'function') as (() => void) | undefined;
  done?.();
  return true;
}) as typeof process.stdout.write;

await import('@jinzcdev/leetcode-mcp-server/build/index.js');
