#!/usr/bin/env node
// Stands in for Claude Code. FAKE_CLAUDE picks how it behaves, and each call is written down for the test.
import { appendFileSync } from 'node:fs';
import { careerReply } from '../agents/career-replies.mjs';
const args = process.argv.slice(2);
const mode = process.env.FAKE_CLAUDE ?? 'ok';
const say = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
if (args[0] === '--version') { console.log('2.1.358 (Claude Code)'); process.exit(0); }
if (args.includes('auth')) {
  if (process.env.FAKE_WAIT_STATUS) await new Promise((r) => setTimeout(r, Number(process.env.FAKE_WAIT_STATUS)));
  const ownSettings = args[args.indexOf('--setting-sources') + 1] !== '' || !args.includes('--setting-sources');
  const plan = { loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'pro', email: 'someone@example.com' };
  const key = { loggedIn: true, authMethod: 'api_key', apiKeySource: mode === 'pays-per-use' ? '/login managed key' : 'ANTHROPIC_API_KEY' };
  console.log(JSON.stringify(mode === 'signed-out' ? { loggedIn: false } : mode === 'pays-per-use' || (mode === 'key-in-settings' && ownSettings) ? key : plan));
  process.exit(0);
}
let prompt = '';
for await (const chunk of process.stdin) prompt += chunk;
if (process.env.FAKE_LOG) appendFileSync(process.env.FAKE_LOG, `${JSON.stringify({ args, prompt, cwd: process.cwd(), env: Object.keys(process.env) })}\n`);
if (mode === 'limit') { say({ type: 'result', is_error: true, result: "You've hit your session limit, resets 5pm" }); process.exit(1); }
if (mode === 'signed-out') { say({ type: 'result', is_error: true, result: 'Not logged in. Please run /login' }); process.exit(1); }
if (mode === 'old') { console.error("error: unknown option '--restricted'"); process.exit(1); }
if (mode === 'silent') process.exit(1);
if (mode === 'slow') await new Promise((r) => setTimeout(r, 20_000));
// The first idea again and again, as a lazy reply would, with new ones only when it is asked for more than one.
const shipLog = { title: 'Ship log', who: 'Harbour masters', method: 'Document reading', pitch: 'Reads the harbour log for you.', build: 'A small pipeline over PDFs.' };
const more = [
  { title: 'Orchard Frost Watch', who: 'Apple growers', method: 'Time series', pitch: 'Warns apple growers hours before frost reaches the lowest rows of trees.', build: 'Start with one public weather station.' },
  { title: 'Braille Menu Maker', who: 'Blind diners', method: 'Photo reading', pitch: 'Turns a photographed restaurant card into a file for a braille printer.', build: 'Try the layout step first.' },
];
if (args.includes('--json-schema')) {
  if (process.env.FAKE_WAIT && prompt.includes('<hackathon')) await new Promise((r) => setTimeout(r, Number(process.env.FAKE_WAIT)));
  const schema = JSON.parse(args[args.indexOf('--json-schema') + 1]);
  const keys = Object.keys(schema.properties);
  if (process.env.FAKE_WAIT_ALL) await new Promise((r) => setTimeout(r, Number(process.env.FAKE_WAIT_ALL)));
  const structured_output = mode === 'malformed' ? { nothing: true }
    : careerReply(schema, prompt) ? careerReply(schema, prompt)
    : keys.includes('problems') ? { problems: [{ title: 'Why did the cache miss?', topic: 'rag', kind: 'debug', level: 3, minutes: 10, prompt: 'The cache never hits.', answer: 'The key holds a timestamp, so it is always new.' }] }
      : keys.includes('hackathons') ? { hackathons: [{ number: 1, directions: [], ideas: prompt.includes('Write those 3') ? [shipLog, ...more] : [shipLog] }, { number: 99, directions: [], ideas: [{ title: 'Stray', who: 'Nobody', method: 'None', pitch: 'Belongs to nothing.', build: 'Must be ignored.' }] }] }
        : { summary: 'A quiet day, with one release that matters.', items: [{ number: 1, summary: 'A new model is out.', lessons: [1, 999] }, { number: 77, summary: 'Belongs to nothing.', lessons: [] }] };
  // A web search shows its results as they arrive, and the answer comes last.
  if (args.includes('stream-json') && mode !== 'no-search') say({ type: 'user', message: { content: [{ type: 'tool_result', content: 'Applied AI Engineer https://boards.greenhouse.io/acmesearch/jobs/4012 and Search Engineer "https://jobs.lever.co/betaworks/11aa/"' }] } });
  console.log(JSON.stringify({ type: 'result', is_error: false, result: '', structured_output }));
} else {
  const delta = (text) => say({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } });
  say({ type: 'system', subtype: 'init' });
  say({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: '/x/plan.md' } }] } });
  say({ type: 'rate_limit_event', rate_limit_info: { unifiedWindows: { five_hour: { utilization: 0.31, resetsAt: 1798560000 } } } });
  delta('Chunk size ');
  delta('matters.');
  if (prompt.includes('write problems')) delta(`\n\n\`\`\`cobalt-problems\n${JSON.stringify([
    { title: 'Pick an overlap', topic: 'rag', kind: 'tradeoff', level: 2, minutes: 8, prompt: 'Choose an overlap.\n\n```python\nx = 1\n```\nWhy?', answer: 'Between 10 and 20 percent, then measure it.' },
    { title: 'Broken', kind: 'debug' },
    { title: 'Split a list', topic: 'coding', kind: 'coding', level: 1, minutes: 10, prompt: 'Split a list in chunks.', answer: 'Slice in a loop over range.', starter: 'def chunk(xs, n):\n    pass\n', tests: 'from submission import chunk\nassert chunk([1, 2, 3], 2) == [[1, 2], [3]]\n' },
  ], null, 1)}\n\`\`\``);
  say({ type: 'result', is_error: false, result: 'Chunk size matters.' });
}
