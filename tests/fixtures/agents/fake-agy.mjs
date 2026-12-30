#!/usr/bin/env node
// Stands in for Antigravity CLI. FAKE_AGY picks how it behaves, and each call is written down for the test.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
const args = process.argv.slice(2);
const mode = process.env.FAKE_AGY ?? 'ok';
if (args[0] === '--version') { console.log('agy 1.4.2'); process.exit(0); }
if (args[0] === 'login') process.exit(mode === 'signed-out' ? 1 : 0);
if (args[0] === 'models') { console.log('Available models:\n  gemini-3.5-pro     Pro\n  gemini-3.5-flash   Flash\n  claude-sonnet      Other'); process.exit(0); }
const given = args[args.indexOf('-p') + 1];
const file = existsSync('request.md') ? readFileSync('request.md', 'utf8') : '';
const prompt = file || given;
if (process.env.FAKE_LOG) appendFileSync(process.env.FAKE_LOG, `${JSON.stringify({ args, prompt, file: Boolean(file), cwd: process.cwd(), env: Object.keys(process.env) })}\n`);
if (mode === 'limit') { console.error('Error: quota exhausted'); process.exit(1); }
console.log(prompt.includes('JSON Schema') ? `Here it is:\n\`\`\`json\n${JSON.stringify({ problems: [{ title: 'Why did the cache miss?', topic: 'rag', kind: 'debug', level: 3, minutes: 10, prompt: 'The cache never hits.', answer: 'The key holds a timestamp, so it is always new.' }] })}\n\`\`\`` : 'Start with 15 percent overlap.');
