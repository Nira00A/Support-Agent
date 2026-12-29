import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import katex from 'katex';
import remarkMath from 'remark-math';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { describe, expect, it } from 'vitest';
import { escapePrices } from '../../tools/prices.ts';
import { content, contentDir } from './helpers.ts';

const { index } = content();

describe('content pack', () => {
  it('has everything the pinned curriculum holds', () => {
    expect(index.lessons).toHaveLength(542);
    expect(index.lessons.filter((l) => l.hasQuiz)).toHaveLength(392);
    expect(index.questions.filter((q) => q.origin === 'curriculum' && q.topic !== 'scenarios')).toHaveLength(482);
    expect(index.questions.filter((q) => q.topic === 'scenarios')).toHaveLength(60);
    expect(index.exercises).toHaveLength(51);
    expect(index.roles).toHaveLength(6);
    expect(existsSync(join(contentDir, 'LICENSE'))).toBe(true);
  });

  it('gives every lesson on a roadmap at least six questions of its own', () => {
    const onRoadmap = new Set(index.roles.flatMap((r) => r.stages.flatMap((s) => s.lessons)));
    const few = [...onRoadmap].filter((id) => index.questions.filter((q) => q.lessons.includes(id)).length < 6);
    expect(onRoadmap.size).toBeGreaterThan(40);
    expect(few).toEqual([]);
    expect(new Set(index.questions.map((q) => q.id)).size).toBe(index.questions.length);
  });

  it('gives every lesson text and three different interview questions', () => {
    for (const lesson of index.lessons) {
      expect(content().lessonBody(lesson.id).length, lesson.id).toBeGreaterThan(500);
      const ids = content().sectionQuestions(lesson.id);
      expect(new Set(ids).size, lesson.id).toBe(3);
      for (const id of ids) expect(content().question(id).answer.length, id).toBeGreaterThan(0);
    }
  });

  it('reads both quiz shapes into one', () => {
    for (const lesson of index.lessons.filter((l) => l.hasQuiz)) {
      for (const q of content().quiz(lesson.id)!) expect(q.options[q.correct], lesson.id).toBeTypeOf('string');
    }
  });

  it('has 180 daily questions, 18 per topic', () => {
    const daily = content().dailyQuestions();
    expect(daily).toHaveLength(180);
    const perTopic = Map.groupBy(daily, (q) => q.tags[0]);
    expect([...perTopic.values()].map((v) => v.length)).toEqual(Array(10).fill(18));
  });

  it('bundles every image the lessons use', () => {
    for (const file of readdirSync(join(contentDir, 'lessons'))) {
      const text = readFileSync(join(contentDir, 'lessons', file), 'utf8');
      for (const m of text.matchAll(/cobalt:\/\/content\/([^)\s]+)/g)) expect(existsSync(join(contentDir, m[1]!)), `${file}: ${m[1]}`).toBe(true);
    }
  });

  it('finds lessons and questions by words', () => {
    expect(content().search('self attention')[0]?.title).toMatch(/Self-Attention/i);
    expect(content().search('   ')).toEqual([]);
    expect(content().search('zzzznothing')).toEqual([]);
  });
});

describe('formulas and prices', () => {
  it('tells money from formulas', () => {
    expect(escapePrices('$1,000-$100,000+ per run')).toBe('\\$1,000-\\$100,000+ per run');
    expect(escapePrices('from $5 to $10, then ($2.50/$10.00)')).toBe('from \\$5 to \\$10, then (\\$2.50/\\$10.00)');
    expect(escapePrices('costs $3/M in|$15/M out')).not.toMatch(/(?<!\\)\$/);
    for (const same of ['$x_i$ and $O(n)$', '$2n$ rows', '`$5` stays', '$$a + b$$', 'cost $\\$5$']) expect(escapePrices(same)).toBe(same);
  });

  it('draws every formula in the curriculum', { timeout: 60_000 }, () => {
    const parser = unified().use(remarkParse).use(remarkMath);
    const problems: string[] = [];
    let count = 0;
    const visit = (node: { type: string; value?: string; lang?: string | null; children?: unknown[] }, file: string) => {
      if (node.type === 'inlineMath' || node.type === 'math' || (node.type === 'code' && node.lang === 'math')) {
        count++;
        try { katex.renderToString(node.value!, { displayMode: node.type !== 'inlineMath', strict: false }); } catch (e) { problems.push(`${file}: ${node.value} (${(e as Error).message})`); }
      }
      for (const child of node.children ?? []) visit(child as typeof node, file);
    };
    const check = (text: string, file: string) => { if (/\$|^```math/m.test(text)) visit(parser.parse(text) as Parameters<typeof visit>[0], file); };
    for (const l of index.lessons) check(content().lessonBody(l.id), l.id);
    for (const q of index.questions) for (const part of content().question(q.id).answer) check(part.body, q.id);
    expect(count).toBeGreaterThan(3000);
    expect(problems).toEqual([]);
  });
});
