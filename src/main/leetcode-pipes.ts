/**
 * The LeetCode server talks over its standard input and output, which a process started by Electron
 * does not have. On Windows they cannot even be replaced, so the server is handed these instead.
 */
import { PassThrough, Writable } from 'node:stream';

const port = process.parentPort;

export const input = new PassThrough();
export const output = new Writable({ decodeStrings: false, write(chunk: string | Buffer, _encoding, done) { port.postMessage(chunk.toString()); done(); } });
/** A line about the helper itself, kept apart from the server's messages. */
export const say = (error: unknown): void => port.postMessage(`helper: ${(error instanceof Error ? error.message : String(error)).split('\n')[0]}\n`);

port.on('message', ({ data }: { data: unknown }) => { if (typeof data === 'string') input.write(data); });
