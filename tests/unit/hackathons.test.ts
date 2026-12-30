import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Assistant } from '../../src/main/services/assistant.ts';
import type { Agents } from '../../src/main/services/agents.ts';
import { sameIdea } from '../../src/main/services/ideas.ts';
import { paysMoney } from '../../src/shared/prizes.ts';
import type { HackathonIdea, Workflow } from '../../src/shared/types.ts';
import { setup } from './helpers.ts';

const listing = (id: string, endsOn = '2027-01-20') => ({ id, site: 'Devpost', title: `Event ${id}`, url: '', startsOn: null, endsOn, place: '', online: true, themes: ['Health'], prize: '$500' });
const idea = (title: string, pitch: string, who = 'someone', method = 'something'): HackathonIdea => ({ title, pitch, build: 'Build the smallest version first.', who, method });

describe('paid or unpaid', () => {
  it('counts only prizes with money in them as paid', () => {
    for (const prize of ['$20,000', '₹1,00,000', '50,000 Usd', '€500', 'Rs. 5000', 'INR 2 lakh', '$1,000 and swag', 'Cash prizes', '10000 dollars', 'US$ 300', '$5k', '$2,000 in cash + $1,000 in credits']) expect(paysMoney(prize), prize).toBe(true);
    for (const prize of ['', '$0', '₹0', '0 Usd', 'Knowledge', 'Kudos', 'Swag', 'Certificates', 'Top 100 get a shirt', '$500 in cloud credits', '3 prizes', 'Amazon vouchers worth ₹500']) expect(paysMoney(prize), prize).toBe(false);
  });
});

describe('starred hackathons', () => {
  it('stay when they end or their site stops listing them', () => {
    const s = setup();
    s.hackathons.merge([listing('a/1', '2026-12-31'), listing('a/2'), listing('a/3')]);
    for (const id of ['a/1', 'a/2']) s.collections.star('hackathon', id, true);
    s.goTo('2027-01-10');
    s.hackathons.merge([]);
    expect(s.hackathons.list().map((h) => h.id)).toEqual(['a/1', 'a/2']);
    expect(s.collections.stars('hackathon')).toHaveLength(2);
    s.collections.star('hackathon', 'a/1', false);
    s.hackathons.merge([]);
    expect(s.hackathons.list().map((h) => h.id)).toEqual(['a/2']);
  });
});

describe('the workflow under a hackathon', () => {
  const flow: Workflow = {
    cards: [{ id: 'one', text: 'Collect', color: 'blue', x: 0, y: 0, w: 220, h: 90 }, { id: 'two', text: 'Train', color: 'green', x: 300, y: 0, w: 220, h: 90 }],
    lines: [{ id: 'l', source: 'one', target: 'two', label: 'clean rows' }, { id: 'lost', source: 'one', target: 'gone', label: '' }],
  };
  it('is saved for each hackathon, and keeps it from being cleared away', () => {
    const s = setup();
    s.hackathons.merge([listing('a/1', '2026-12-31'), listing('a/2')]);
    expect(s.hackathons.workflow('a/1')).toEqual({ cards: [], lines: [] });
    s.hackathons.saveWorkflow('a/1', flow);
    expect(s.hackathons.workflow('a/1')).toEqual({ cards: flow.cards, lines: [flow.lines[0]] });
    expect(s.hackathons.workflow('a/2').cards).toEqual([]);
    s.goTo('2027-02-10');
    s.hackathons.merge([]);
    expect(s.hackathons.list().map((h) => h.id)).toEqual(['a/1']);
    s.hackathons.saveWorkflow('a/1', { cards: [], lines: [] });
    s.hackathons.merge([]);
    expect(s.hackathons.list()).toEqual([]);
  });

  it('goes with an own hackathon that is removed', () => {
    const s = setup();
    const id = s.hackathons.add({ title: 'Mine', url: '', startsOn: null, endsOn: '2027-01-05', place: '', prize: '₹5,000' });
    expect(s.hackathons.get(id).prize).toBe('₹5,000');
    s.collections.star('hackathon', id, true);
    s.hackathons.saveWorkflow(id, flow);
    s.hackathons.join(id, false);
    expect([s.hackathons.list(), s.collections.stars('hackathon'), s.hackathons.workflow(id).cards]).toEqual([[], [], []]);
  });
});

describe('ideas that differ', () => {
  const first = idea('Clinic Queue Whisperer', 'Patients in rural clinics wait hours. It predicts waiting time from the paper register and texts each family when to leave home.', 'rural clinic patients', 'time series forecasting');
  const reworded = idea('Clinic Queue Predictor', 'Families wait for hours in rural clinics. This predicts the waiting time from the register and sends a text when they should leave home.', 'patients of rural clinics', 'forecasting');
  const other = idea('Pill Bottle Reader', 'Blind people cannot tell their medicines apart. A phone camera reads the label aloud and warns about two that must not be mixed.', 'blind people', 'on-device vision');
  const third = idea('Allergy Menu Check', 'Travellers with allergies photograph a menu. It names the risky dishes in the local language for the waiter.', 'travellers with allergies', 'OCR and translation');

  it('knows a reworded idea from a new one', () => {
    expect(sameIdea(first, reworded)).toBe(true);
    expect(sameIdea(first, other)).toBe(false);
    expect(sameIdea(other, third)).toBe(false);
  });

  /** A Claude that gives these replies in turn and keeps what it was asked. */
  const claude = (...replies: HackathonIdea[][]) => {
    const prompts: string[] = [];
    const fake = { structured: async (_: string, prompt: string) => { prompts.push(prompt); return { hackathons: [{ number: 1, directions: [], ideas: replies.shift() ?? [] }] }; } };
    return { prompts, code: { current: () => fake } as unknown as Agents };
  };
  const start = (code: Agents) => {
    const s = setup();
    s.hackathons.merge([listing('a/1'), listing('a/2')]);
    return { s, assistant: new Assistant(s, code, () => {}) };
  };
  const signal = new AbortController().signal;

  it('shows Claude every earlier idea, and those of other hackathons', async () => {
    const { prompts, code } = claude([other]);
    const { s, assistant } = start(code);
    s.hackathons.addIdeas('a/1', [first]);
    s.hackathons.addIdeas('a/2', [third]);
    await assistant.ideas([s.hackathons.get('a/1')], 1, signal);
    expect(prompts).toHaveLength(1);
    for (const text of [first.title, first.pitch, third.title]) expect(prompts[0]).toContain(text);
    expect(s.hackathons.get('a/1').ideas.map((i) => i.title)).toEqual([first.title, other.title]);
  });

  it('turns down repeats and asks again for the missing ones', async () => {
    const { prompts, code } = claude([reworded, other, { ...other, title: 'Pill Bottle Voice' }], [third]);
    const { s, assistant } = start(code);
    s.hackathons.addIdeas('a/1', [first]);
    await assistant.ideas([s.hackathons.get('a/1')], 3, signal);
    expect(prompts).toHaveLength(2);
    expect(prompts[1]).toContain(reworded.title);
    expect(s.hackathons.get('a/1').ideas.map((i) => i.title)).toEqual([first.title, other.title, third.title]);
  });

  it('keeps what it has if the second call fails, and says so if nothing is new', async () => {
    const failing = claude([other]);
    const structured = failing.code.current().structured.bind(failing.code);
    let calls = 0;
    failing.code.current().structured = (async (...a: Parameters<typeof structured>) => { if (++calls === 2) throw new Error('Limit'); return structured(...a); }) as typeof structured;
    const one = start(failing.code);
    await one.assistant.ideas([one.s.hackathons.get('a/1')], 3, signal);
    expect(one.s.hackathons.get('a/1').ideas).toHaveLength(1);

    const two = start(claude([reworded], [reworded]).code);
    two.s.hackathons.addIdeas('a/1', [first]);
    await expect(two.assistant.ideas([two.s.hackathons.get('a/1')], 3, signal)).rejects.toThrow(/already have/);
    expect(two.s.hackathons.get('a/1').ideas).toHaveLength(1);
  });

  it('lets Claude read the workflow and the role paths', () => {
    const { s, assistant } = start(claude().code);
    s.hackathons.saveWorkflow('a/1', { cards: [{ id: 'x', text: 'Scan labels', color: 'blue', x: 0, y: 0, w: 200, h: 80 }, { id: 'y', text: 'Read aloud', color: 'blue', x: 0, y: 200, w: 200, h: 80 }], lines: [{ id: 'l', source: 'x', target: 'y', label: 'text' }] });
    const folder = assistant.prepareFolder({ screen: 'hackathons', id: 'a/1' });
    expect(readFileSync(join(folder, 'on-screen.md'), 'utf8')).toContain('Scan labels -> Read aloud (text)');
    expect(readFileSync(join(folder, 'paths.md'), 'utf8')).toContain('Agentic AI engineer');
    rmSync(folder, { recursive: true });
  });
});
