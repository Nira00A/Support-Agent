import { createRequire } from 'node:module';

/** Electron downloads itself the first time it is needed. Doing that here stops the test workers from all doing it at once. */
export default function setup(): void {
  createRequire(import.meta.url)('electron');
}
