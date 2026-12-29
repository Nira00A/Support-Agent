import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ContentStore } from '../../src/main/services/content.ts';

export const contentDir = join(import.meta.dirname, '..', '..', 'resources', 'content');
let store: ContentStore | undefined;
export const content = () => (store ??= new ContentStore(contentDir));
export const tempDir = () => mkdtempSync(join(tmpdir(), 'cobalt-'));
