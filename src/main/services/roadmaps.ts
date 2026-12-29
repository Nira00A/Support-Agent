import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { CustomMap, CustomMapSummary, MapStage } from '../../shared/types.ts';
import type { Clock } from './activity.ts';
import { writeFileAtomic } from './files.ts';

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const PER_ROW = 4;

/** Maps the owner draws, one JSON file each. */
export class Roadmaps {
  readonly #dir: string;
  readonly #now: Clock;
  constructor(dataDir: string, now: Clock) { this.#dir = join(dataDir, 'roadmaps'); this.#now = now; }

  list(isDone: (lessonId: string) => boolean): CustomMapSummary[] {
    if (!existsSync(this.#dir)) return [];
    return readdirSync(this.#dir).flatMap((name) => {
      const id = name.replace(/\.json$/, '');
      if (!name.endsWith('.json') || !ID.test(id)) return [];
      try {
        const map = this.get(id);
        const done = map.nodes.filter((n) => (n.kind === 'lesson' ? isDone(n.ref) : n.done)).length;
        return [{ id, title: map.title, nodes: map.nodes.length, done, updatedAt: map.updatedAt }];
      } catch {
        return [{ id, title: `Unreadable file: ${name}`, nodes: 0, done: 0, updatedAt: '' }];
      }
    }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  get(id: string): CustomMap { return JSON.parse(readFileSync(this.#file(id), 'utf8')) as CustomMap; }

  save(map: CustomMap): void { writeFileAtomic(this.#file(map.id), JSON.stringify({ ...map, updatedAt: this.#now().toISOString() }, null, 2)); }

  remove(id: string): void { rmSync(this.#file(id), { force: true }); }

  /** A new map, empty or laid out from the current path in rows that alternate direction. */
  create(title: string, stages: readonly MapStage[] = []): string {
    const levels = stages.flatMap((s) => s.levels);
    const nodes = levels.map((level, i) => {
      const row = Math.floor(i / PER_ROW);
      const column = row % 2 ? PER_ROW - 1 - (i % PER_ROW) : i % PER_ROW;
      return { id: `n${i + 1}`, kind: 'lesson' as const, ref: level.lesson.id, label: level.lesson.title, color: 'blue', done: false, x: column * 260, y: row * 150 };
    });
    const edges = nodes.slice(1).map((node, i) => ({ id: `e${i + 1}`, source: nodes[i]!.id, target: node.id }));
    const id = randomUUID();
    this.save({ id, title, nodes, edges, updatedAt: '' });
    return id;
  }

  #file(id: string): string {
    if (!ID.test(id)) throw new Error('Invalid map id.');
    return join(this.#dir, `${id}.json`);
  }
}
