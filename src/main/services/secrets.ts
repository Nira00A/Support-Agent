import { existsSync, readFileSync } from 'node:fs';
import { writeFileAtomic } from './files.ts';

export interface Cipher { available: () => boolean; encrypt: (text: string) => Buffer; decrypt: (data: Buffer) => string }
export type SecretName = 'leetcode' | 'kaggle';

/** Tokens, locked by Windows for this account. They stay outside the data folder, so no backup or sync holds them. */
export class Secrets {
  readonly #file: string;
  readonly #cipher: Cipher;
  constructor(file: string, cipher: Cipher) { this.#file = file; this.#cipher = cipher; }

  has(name: SecretName): boolean { return name in this.#read(); }

  get(name: SecretName): string | null {
    const saved = this.#read()[name];
    if (!saved) return null;
    // A copy from another PC or account cannot be unlocked, so it counts as absent.
    try { return this.#cipher.decrypt(Buffer.from(saved, 'base64')); } catch { return null; }
  }

  set(name: SecretName, value: string | null): void {
    const { [name]: _, ...rest } = this.#read();
    if (value === null) { writeFileAtomic(this.#file, JSON.stringify(rest)); return; }
    if (!this.#cipher.available()) throw new Error('This PC cannot lock the token safely, so Cobalt did not save it.');
    writeFileAtomic(this.#file, JSON.stringify({ ...rest, [name]: this.#cipher.encrypt(value).toString('base64') }));
  }

  #read(): Record<string, string> {
    if (!existsSync(this.#file)) return {};
    try { return JSON.parse(readFileSync(this.#file, 'utf8')) as Record<string, string>; } catch { return {}; }
  }
}
