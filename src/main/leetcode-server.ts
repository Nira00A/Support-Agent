/**
 * Runs the LeetCode MCP server in a process of its own. Such a process has no console, and on
 * Windows not even an empty one, so nothing here touches the real input and output. Messages
 * arrive through Electron's port and are handed to the server as if they were typed.
 */
import { PassThrough, Writable } from 'node:stream';

const port = process.parentPort;
const say = (error: unknown) => port.postMessage(`helper: ${(error instanceof Error ? error.message : String(error)).split('\n')[0]}\n`);

const input = new PassThrough();
const output = new Writable({ decodeStrings: false, write(chunk: string | Buffer, _encoding, done) { port.postMessage(chunk.toString()); done(); } });
Object.defineProperty(process, 'stdin', { value: input });
Object.defineProperty(process, 'stdout', { value: output });
// Electron and Windows add arguments of their own, which the server would read as its settings.
process.argv = process.argv.slice(0, 2);
// Its last words need a moment to get through before it stops.
const fail = (error: unknown) => { say(error); setTimeout(() => process.exit(1), 100); };
process.on('uncaughtException', fail);
process.on('unhandledRejection', fail);
port.on('message', ({ data }: { data: unknown }) => { if (typeof data === 'string') input.write(data); });

await import('@jinzcdev/leetcode-mcp-server/build/index.js').catch(fail);
