import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Agents } from '../../src/main/services/agents.ts';
import { Assistant } from '../../src/main/services/assistant.ts';
import { findCodex, strictShape } from '../../src/main/services/codex.ts';
import { packContext } from '../../src/main/services/context.ts';
import { findAntigravity } from '../../src/main/services/gemini.ts';
import { said } from '../../src/main/services/ollama.ts';
import type { AgentId, AppEvent } from '../../src/shared/types.ts';
import { fakeOllama } from '../fixtures/agents/fake-ollama.ts';
import { setup, tempDir } from './helpers.ts';

const RAG = 'phases/11-llm-engineering/06-rag';
const fixtures = join(import.meta.dirname, '..', 'fixtures', 'agents');
const today = { screen: 'today', id: '' };
const never = () => new AbortController().signal;
const closing: (() => void)[] = [];
afterEach(() => { for (const close of closing.splice(0)) close(); });

function start(agent: AgentId, env: Record<string, string> = {}, local?: string) {
  const s = setup();
  const log = join(tempDir(), 'calls.log');
  const events: AppEvent[] = [];
  const logged: string[] = [];
  s.settings.update({ agent });
  const agents = new Agents({
    settings: () => s.settings.get(), log: (id, kind, ok) => logged.push(`${id} ${kind} ${ok}`), stand: { claude: join(fixtures, '..', 'claude', 'fake-claude.mjs'), gpt: join(fixtures, 'fake-codex.mjs'), gemini: join(fixtures, 'fake-agy.mjs'), local },
    env: { ...process.env, OPENAI_API_KEY: 'x', CODEX_API_KEY: 'x', GEMINI_API_KEY: 'x', GOOGLE_API_KEY: 'x', FAKE_LOG: log, ...env },
  });
  closing.push(() => agents.stop());
  const calls = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { args: string[]; prompt: string; shape: { required: string[] } | null; file?: boolean; cwd: string; env: string[] }) : []);
  return { ...s, agents, assistant: new Assistant(s, agents, (e) => events.push(e)), events, logged, calls };
}
const problems = (s: ReturnType<typeof start>) => s.assistant.writeProblems({ about: 'caching', kind: 'any', level: 0, count: 1 }, never());

describe('GPT through Codex', () => {
  it('answers from what it is given, with every tool switched off and no key that costs money', async () => {
    const s = start('gpt');
    s.settings.update({ agentModel: { gpt: 'gpt-6-astra' } });
    const { chat, message } = await s.assistant.send({ text: 'What matters in chunking?', place: { screen: 'lesson', id: RAG } });
    expect(message).toMatchObject({ role: 'claude', agent: 'gpt', text: 'Overlap keeps sentences whole.\n\nMeasure it on your own questions.' });
    expect(s.events.filter((e) => e.type === 'chat').map((e) => e.delta).join('')).toBe(message.text);
    const [{ args, prompt, env, cwd }] = s.calls() as [ReturnType<typeof s.calls>[number]];
    expect(args).toEqual(expect.arrayContaining(['--ephemeral', '--ignore-user-config', '--no-subagents', 'read-only', 'features.shell_tool=false', 'features.unified_exec=false', 'features.apps=false', 'gpt-6-astra']));
    // A switch this Codex does not know would make it refuse to start.
    expect(args.join(' ')).not.toContain('view_image');
    expect(env.filter((e) => /OPENAI|CODEX_API/.test(e))).toEqual([]);
    expect(cwd).not.toContain(s.db.dir);
    expect(existsSync(cwd)).toBe(false);
    expect(prompt).toContain('# Lesson:');
    expect(prompt).toContain('You have no tools');
    await s.assistant.send({ chat, text: 'And after that?', place: today });
    expect(s.calls()[1]!.prompt).toContain('What matters in chunking?');
    expect(s.assistant.messages(chat).map((m) => m.agent)).toEqual(['gpt', 'gpt', 'gpt', 'gpt']);
    expect(s.logged).toEqual(['gpt chat true', 'gpt chat true']);
  });

  it('writes problems in a shape OpenAI accepts', async () => {
    const s = start('gpt');
    expect((await problems(s)).added).toHaveLength(1);
    const { shape } = s.calls()[0]!;
    const item = (shape as unknown as { properties: { problems: { items: { required: string[]; properties: Record<string, unknown>; additionalProperties: boolean } } } }).properties.problems.items;
    expect(item.required).toEqual(Object.keys(item.properties));
    expect(item.additionalProperties).toBe(false);
    expect(strictShape({ type: 'object', properties: { a: { const: 1, minimum: 0 }, b: { type: 'string' } }, required: ['a'] })).toEqual({
      type: 'object', properties: { a: { enum: [1] }, b: { anyOf: [{ type: 'string' }, { type: 'null' }] } }, required: ['a', 'b'], additionalProperties: false,
    });
  });

  it('refuses an API key, an old version and a tool, and explains a limit', async () => {
    const ask = (mode: string) => start('gpt', { FAKE_CODEX: mode }).assistant.send({ text: 'x', place: today });
    await expect(ask('pays-per-use')).rejects.toThrow(/charged per use/);
    await expect(ask('signed-out')).rejects.toThrow(/not signed in/);
    await expect(ask('old')).rejects.toThrow(/Update Codex/);
    await expect(ask('limit')).rejects.toThrow(/ChatGPT plan has reached its limit.*3 hours/);
    expect((await ask('reconnects')).message.text).toContain('Overlap');
    const from = Date.now();
    await expect(ask('runs-commands')).rejects.toThrow(/does not allow/);
    expect(Date.now() - from).toBeLessThan(5000);
    expect(await start('gpt', { FAKE_CODEX: 'pays-per-use' }).agents.get('gpt').status()).toMatchObject({ state: 'signed-out' });
    expect(await start('gpt').agents.get('gpt').status()).toEqual({ state: 'ready', plan: 'ChatGPT', version: '0.180.0', models: [{ id: 'gpt-6-astra', name: 'GPT-6 Astra' }] });
  });
});

it('keeps two Cobalts that ask at the same moment apart', async () => {
  const [a, b] = [start('gpt'), start('gpt')];
  await Promise.all([a, b].map(async (s) => { for (const text of ['x', 'y']) await s.assistant.send({ text, place: today }); }));
  expect(new Set([...a.calls(), ...b.calls()].map((c) => c.cwd)).size).toBe(4);
});

describe('Gemini through Antigravity', () => {
  it('answers, and gets a long question as a file', async () => {
    const s = start('gemini');
    s.settings.update({ agentModel: { gemini: 'gemini-3.5-pro' } });
    const { message } = await s.assistant.send({ text: 'What matters in chunking?', place: { screen: 'lesson', id: RAG } });
    expect(message).toMatchObject({ agent: 'gemini', text: 'Start with 15 percent overlap.' });
    const { args, env } = s.calls()[0]!;
    expect(args.slice(0, 4)).toEqual(['--mode', 'default', '--model', 'gemini-3.5-pro']);
    expect(env.filter((e) => /GEMINI_API|GOOGLE_API/.test(e))).toEqual([]);
    const long = await s.agents.get('gemini').ask({ prompt: '"'.repeat(20_000), system: '', cwd: '', dirs: [], signal: never(), onText: () => {}, onTool: () => {} });
    expect(long).toBeTruthy();
    expect(s.calls()[1]).toMatchObject({ file: true });
    expect(s.calls()[1]!.args.join(' ').length).toBeLessThan(400);
  });
  it('reads problems out of a reply with words around them', async () => {
    const s = start('gemini');
    expect((await problems(s)).added).toHaveLength(1);
  });
  it('says what is wrong, and lists its own models only', async () => {
    expect(await start('gemini', { FAKE_AGY: 'signed-out' }).agents.get('gemini').status()).toMatchObject({ state: 'signed-out' });
    await expect(start('gemini', { FAKE_AGY: 'limit' }).assistant.send({ text: 'x', place: today })).rejects.toThrow(/Google plan has reached its limit/);
    expect(await start('gemini').agents.get('gemini').status()).toMatchObject({ state: 'ready', version: '1.4.2', models: [{ id: 'gemini-3.5-pro', name: 'Gemini 3.5 Pro' }, { id: 'gemini-3.5-flash' }] });
  });
});

describe('local models through Ollama', () => {
  it('uses a model on this PC, hides its thinking, and never picks a cloud one by itself', async () => {
    const o = await fakeOllama(); closing.push(o.close);
    const s = start('local', {}, o.url);
    expect(await s.agents.get('local').status()).toMatchObject({ state: 'ready', models: [{ id: 'deepseek-r1:8b' }, { id: 'gpt-oss:120b-cloud', cloud: true }] });
    const { message } = await s.assistant.send({ text: 'What matters in chunking?', place: { screen: 'lesson', id: RAG } });
    expect(message.text).toBe('Small chunks win.');
    expect(s.events.filter((e) => e.type === 'chat').map((e) => e.delta).join('')).toBe('Small chunks win.');
    expect(o.calls[0]).toMatchObject({ model: 'deepseek-r1:8b' });
    expect(o.calls[0]!.messages.reduce((n, m) => n + m.content.length, 0)).toBeLessThan(24_000);
    expect((await problems(s)).added).toHaveLength(1);
    expect(o.calls[1]!.format).toBeTruthy();
    s.settings.update({ agentModel: { local: 'gpt-oss:120b-cloud' } });
    await s.assistant.send({ text: 'x', place: today });
    expect(o.calls[2]!.model).toBe('gpt-oss:120b-cloud');
  });
  it('says when Ollama is not running, has no model, or only cloud ones', async () => {
    expect(await start('local', {}, 'http://127.0.0.1:9').agents.get('local').status()).toMatchObject({ state: 'missing' });
    await expect(start('local', {}, 'http://127.0.0.1:9').assistant.send({ text: 'x', place: today })).rejects.toThrow(/not running/);
    const none = await fakeOllama([]); closing.push(none.close);
    expect(await start('local', {}, none.url).agents.get('local').status()).toMatchObject({ state: 'no-model' });
    const cloud = await fakeOllama(['x:cloud']); closing.push(cloud.close);
    await expect(start('local', {}, cloud.url).assistant.send({ text: 'x', place: today })).rejects.toThrow(/Choose a model/);
    expect(cloud.calls).toEqual([]);
  });
  it('shows nothing of a thought that is still being written', () => {
    for (const part of ['<', '<think', '<think>', '<think>abc']) expect(said(part)).toBe('');
    expect(said('<think>a</think> Yes')).toBe('Yes');
    expect(said('x < y')).toBe('x < y');
  });
});

it('gives an agent without files what the question needs, within its room, and only what is allowed', () => {
  const s = start('gpt');
  s.applications.save({ platformId: 1, company: 'Acme', role: 'AI', status: 'applied', appliedOn: null, location: '', link: '', contact: 'priya@example.com', nextStep: '', nextStepOn: null, notes: '' });
  const pack = (question: string, room = 20_000) => packContext({ folder: s.assistant.prepareFolder(today), question, room, lessons: [{ id: 'a', title: 'Chunking text', text: () => 'LESSON' .repeat(80) }], notes: [{ id: 'n', title: 'mine', text: () => `My chunking note. ${'x'.repeat(400)}` }] });
  expect(pack('Which company should I chase?')).toContain('Acme');
  expect(pack('Which company should I chase?')).not.toContain('priya@');
  expect(pack('Explain chunking')).toMatch(/My chunking note[\s\S]*LESSON/);
  expect(pack('Explain chunking')).not.toContain('Acme');
  expect(pack('What should I fix first?')).toContain('# Progress towards');
  expect(pack('What should I fix first?', 4000).length).toBeLessThan(4600);
  s.settings.update({ claudeJobs: false });
  expect(pack('Which company should I chase?')).not.toContain('Acme');
});

it('finds the programs where their installers put them', () => {
  const at = (path: string) => (p: string) => p.replaceAll('/', '\\') === path;
  const env = { LOCALAPPDATA: 'C:\\L', APPDATA: 'C:\\R', PATH: 'C:\\Tools' };
  expect(findCodex(env, at('C:\\L\\Programs\\OpenAI\\Codex\\bin\\codex.exe'), true)).toBeTruthy();
  expect(findCodex(env, at('C:\\R\\npm\\node_modules\\@openai\\codex\\node_modules\\@openai\\codex-win32-x64\\vendor\\x86_64-pc-windows-msvc\\bin\\codex.exe'), true)).toBeTruthy();
  expect(findCodex(env, at('C:\\Tools\\codex.exe'), true)).toBeTruthy();
  expect(findAntigravity(env, at('C:\\L\\agy\\bin\\agy.exe'), true)).toBeTruthy();
  expect(findAntigravity(env, () => false, true)).toBeNull();
});

describe('who answers', () => {
  it('another connected agent takes over while the chosen one is not there', async () => {
    const { agents } = start('gemini', { FAKE_AGY: 'signed-out' }, 'http://127.0.0.1:9');
    // Nothing is known yet, so the choice stands.
    expect(agents.current().id).toBe('gemini');
    expect((await agents.ready())!.id).toBe('claude');
    expect(agents.current().id).toBe('claude');
  });
  it('nobody is there, and that is no error', async () => {
    const { agents } = start('claude', { FAKE_CLAUDE: 'signed-out', FAKE_CODEX: 'signed-out', FAKE_AGY: 'signed-out' }, 'http://127.0.0.1:9');
    expect(await agents.ready()).toBeNull();
    expect(agents.current().id).toBe('claude');
  });
  it('only Claude and GPT can search the web', () => {
    const { agents } = start('claude');
    expect((['claude', 'gpt', 'gemini', 'local'] as const).filter((id) => agents.get(id).search)).toEqual(['claude', 'gpt']);
  });
});
