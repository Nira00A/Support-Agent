import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { content, contentDir } from './helpers.ts';

const { index } = content();

describe('content pack', () => {
  it('has everything the pinned curriculum holds', () => {
    expect(index.lessons).toHaveLength(542);
    expect(index.lessons.filter((l) => l.hasQuiz)).toHaveLength(392);
    expect(index.questions.filter((q) => q.kind !== 'daily' && q.topic !== 'scenarios')).toHaveLength(482);
    expect(index.questions.filter((q) => q.topic === 'scenarios')).toHaveLength(60);
    expect(index.exercises).toHaveLength(51);
    expect(index.roles).toHaveLength(6);
    expect(existsSync(join(contentDir, 'LICENSE'))).toBe(true);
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
