import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ContentStore } from '../../src/main/services/content.ts';

export const contentDir = join(import.meta.dirname, '..', '..', 'resources', 'content');
let store: ContentStore | undefined;
export const content = () => (store ??= new ContentStore(contentDir));
export const tempDir = () => mkdtempSync(join(tmpdir(), 'cobalt-'));

import { Db } from '../../src/main/services/database.ts';
import { createServices } from '../../src/main/services/index.ts';

export const checkScript = join(import.meta.dirname, '..', '..', 'resources', 'exercise-check.py');

/** Services on a fresh folder, with a clock the test controls. */
export function setup(start = '2026-12-29T10:00:00') {
  const clock = { now: new Date(start) };
  const db = Db.open(tempDir(), clock.now);
  const services = createServices({ db, content: content(), checkScript, now: () => clock.now });
  const goTo = (day: string) => { clock.now = new Date(`${day}T10:00:00`); };
  return { ...services, clock, goTo };
}
