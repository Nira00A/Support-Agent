#!/usr/bin/env node
// Stands in for Codex. FAKE_CODEX picks how it behaves, and each call is written down for the test.
import { careerReply } from './career-replies.mjs';
import { appendFileSync, readFileSync } from 'node:fs';
const args = process.argv.slice(2);
const mode = process.env.FAKE_CODEX ?? 'ok';
const say = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
if (args[0] === '--version') { console.log('codex-cli 0.180.0'); process.exit(0); }
if (args[0] === 'login') {
  console.error(mode === 'signed-out' ? 'Not logged in' : mode === 'pays-per-use' ? 'API key configured (sk-...abc)' : 'Logged in using ChatGPT');
  process.exit(mode === 'signed-out' ? 1 : 0);
}
if (args[0] === 'features') { console.log(['apps', ...(mode === 'old' ? [] : ['shell_tool', 'unified_exec']), 'web_search', 'plugins'].map((f) => `${f}    stable    true`).join('\n')); process.exit(0); }
if (args[0] === 'debug') { console.log(JSON.stringify({ models: [{ slug: 'gpt-6-astra', display_name: 'GPT-6-Astra', visibility: 'list' }, { slug: 'internal', display_name: 'Internal', visibility: 'hide' }] })); process.exit(0); }
let prompt = '';
for await (const chunk of process.stdin) prompt += chunk;
const shape = args.includes('--output-schema') ? JSON.parse(readFileSync(args[args.indexOf('--output-schema') + 1], 'utf8')) : null;
if (process.env.FAKE_LOG) appendFileSync(process.env.FAKE_LOG, `${JSON.stringify({ args, prompt, shape, cwd: process.cwd(), env: Object.keys(process.env) })}\n`);
const reply = (text) => say({ type: 'item.completed', item: { id: 'item_1', type: 'agent_message', text } });
say({ type: 'thread.started', thread_id: 'x' });
say({ type: 'turn.started' });
if (mode === 'reconnects') say({ type: 'error', message: 'Reconnecting... 1/5 (stream disconnected before completion)' });
if (mode === 'limit') { say({ type: 'error', message: "You've hit your usage limit. Try again in 3 hours." }); say({ type: 'turn.failed', error: { message: "You've hit your usage limit. Try again in 3 hours." } }); process.exit(1); }
if (mode === 'runs-commands') { say({ type: 'item.started', item: { type: 'command_execution', command: 'cat secret' } }); await new Promise((r) => setTimeout(r, 20_000)); }
if (shape && careerReply(shape, prompt)) reply(JSON.stringify(careerReply(shape, prompt)));
else if (shape) reply(JSON.stringify({ problems: [{ title: 'Why did the cache miss?', topic: 'rag', kind: 'debug', level: 3, minutes: 10, prompt: 'The cache never hits.', answer: 'The key holds a timestamp, so it is always new.', followUps: null, mistakes: null, starter: null, tests: null }] }));
else { reply('Overlap keeps sentences whole.'); reply('Measure it on your own questions.'); }
say({ type: 'turn.completed', usage: { input_tokens: 1, output_tokens: 1 } });
