/** Runs the LeetCode MCP server in a process of its own. electron.vite.config.ts connects it to the pipes. */
import { say } from './leetcode-pipes.ts';

// Its last words need a moment to get through before it stops.
const fail = (error: unknown) => { say(error); setTimeout(() => process.exit(1), 100); };
process.on('uncaughtException', fail);
process.on('unhandledRejection', fail);
// Electron adds arguments of its own, which the server would read as its settings.
process.argv = process.argv.slice(0, 2);

await import('@jinzcdev/leetcode-mcp-server/build/index.js').catch(fail);
