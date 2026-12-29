import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Db } from '../../src/main/services/database.ts';
import { DataLocation } from '../../src/main/services/location.ts';
import { Session } from '../../src/main/session.ts';
import { checkScript, content, tempDir } from './helpers.ts';

function start() {
  const root = tempDir();
  const session = new Session({ location: new DataLocation(join(root, 'location.json'), join(root, 'Cobalt')), content: content(), checkScript });
  return { root, session };
}

describe('session', () => {
  it('opens even when the daily backup cannot be written', () => {
    const { root, session } = start();
    session.start();
    session.close();
    rmSync(join(root, 'Cobalt', 'backups'), { recursive: true });
    const backup = Db.prototype.backup;
    Db.prototype.backup = () => { throw new Error('disk full'); };
    try { expect(session.start().status).toBe('ready'); } finally { Db.prototype.backup = backup; }
    expect(session.services.settings.get().minutesPerDay).toBe(120);
    session.close();
  });

  it('goes back to the folder in use when another one cannot be opened', () => {
    const { root, session } = start();
    session.start();
    session.services.settings.update({ minutesPerDay: 45 });
    const newer = join(root, 'Newer');
    const db = Db.open(newer);
    db.run('PRAGMA user_version = 99');
    db.close();
    expect(() => session.switchTo(newer)).toThrow('newer version');
    expect(session.state).toMatchObject({ status: 'ready', dir: join(root, 'Cobalt') });
    expect(session.services.settings.get().minutesPerDay).toBe(45);

    const broken = join(root, 'Broken');
    mkdirSync(broken);
    writeFileSync(join(broken, 'cobalt.db'), 'x'.repeat(9000));
    expect(() => session.switchTo(broken)).toThrow('damaged');
    expect(session.services.settings.get().minutesPerDay).toBe(45);
    session.close();
  });
});
