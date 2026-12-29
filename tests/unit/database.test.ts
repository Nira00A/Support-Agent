import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DamagedDatabaseError, Db, listBackups, restoreBackup } from '../../src/main/services/database.ts';
import { tempDir } from './helpers.ts';

const at = (day: number) => new Date(Date.UTC(2026, 11, day, 9));
const put = (db: Db, value: string) => db.run(`INSERT INTO settings VALUES ('x', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value`, value);
const value = (db: Db) => db.get<{ value: string }>(`SELECT value FROM settings WHERE key = 'x'`)?.value;

describe('database', () => {
  it('keeps data between openings', () => {
    const dir = tempDir();
    let db = Db.open(dir);
    put(db, 'kept');
    db.close();
    db = Db.open(dir);
    expect(value(db)).toBe('kept');
    db.close();
  });

  it('undoes a failed transaction', () => {
    const db = Db.open(tempDir());
    expect(() => db.tx(() => { put(db, 'gone'); throw new Error('stop'); })).toThrow('stop');
    expect(value(db)).toBeUndefined();
    db.close();
  });

  it('backs up before a migration and keeps the old version if it fails', () => {
    const dir = tempDir();
    const first = 'CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT) STRICT';
    let db = Db.open(dir, at(1), [first]);
    put(db, 'old');
    db.close();
    expect(() => Db.open(dir, at(2), [first, 'CREATE TABLE extra (a TEXT) STRICT; NOT SQL'])).toThrow();
    expect(listBackups(dir)).toHaveLength(1);
    db = Db.open(dir, at(3), [first, 'CREATE TABLE extra (a TEXT) STRICT']);
    expect(value(db)).toBe('old');
    db.close();
    expect(() => Db.open(dir, at(4), [first])).toThrow(/newer version/);
  });

  it('does not call a file damaged when it only cannot be opened', () => {
    const dir = tempDir();
    mkdirSync(join(dir, 'cobalt.db'));
    let error: unknown;
    try { Db.open(dir); } catch (e) { error = e; }
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(DamagedDatabaseError);
  });

  it('keeps the last 14 backups and makes one a day', () => {
    const dir = tempDir();
    const db = Db.open(dir);
    for (let day = 1; day <= 16; day++) { db.backupOncePerDay(at(day)); db.backupOncePerDay(at(day)); }
    const names = listBackups(dir);
    expect(names).toHaveLength(14);
    expect(names[0]).toContain('2026-12-16');
    expect(names.at(-1)).toContain('2026-12-03');
    db.close();
  });

  it('reports a damaged file without replacing it, and restores a backup', () => {
    const dir = tempDir();
    let db = Db.open(dir);
    put(db, 'safe');
    db.backup();
    db.close();
    writeFileSync(join(dir, 'cobalt.db'), 'not a database '.repeat(500));
    expect(() => Db.open(dir)).toThrow(DamagedDatabaseError);
    expect(readFileSync(join(dir, 'cobalt.db'), 'utf8')).toMatch(/^not a database/);
    restoreBackup(dir, listBackups(dir)[0]!);
    db = Db.open(dir);
    expect(value(db)).toBe('safe');
    db.close();
    expect(readdirSync(join(dir, 'backups')).some((f) => f.startsWith('replaced-'))).toBe(true);
    expect(() => restoreBackup(dir, '../cobalt.db')).toThrow();
    expect(existsSync(join(dir, 'cobalt.db'))).toBe(true);
  });
});
