import { describe, expect, it } from 'vitest';
import { AppUpdates, type UpdateEngine } from '../../src/main/services/app-updates.ts';
import type { UpdateState } from '../../src/shared/types.ts';

function setup(engine: Partial<UpdateEngine> | null = {}, allowed = () => true) {
  const seen: UpdateState[] = [];
  const calls: string[] = [];
  const clock = { now: new Date('2026-12-29T09:00:00Z') };
  const updates = new AppUpdates({
    version: '2.1.5',
    engine: engine && {
      check: async () => { calls.push('check'); return '2.1.9'; },
      download: async (tell) => { calls.push('download'); for (const p of [0, 10.2, 10.4, 100]) tell(p); },
      install: () => { calls.push('install'); },
      ...engine,
    },
    allowed, now: () => clock.now, emit: (s) => seen.push(s),
  });
  return { updates, seen, calls, clock };
}

describe('updating the app', () => {
  it('finds, downloads and installs a new version, each only when asked', async () => {
    const { updates, seen, calls } = setup();
    expect(await updates.check()).toMatchObject({ status: 'available', version: '2.1.9' });
    expect(calls).toEqual(['check']);
    expect(await updates.download()).toMatchObject({ status: 'ready', version: '2.1.9' });
    // One message for each whole percent, not for every piece.
    expect(seen.filter((s) => s.status === 'downloading').map((s) => s.percent)).toEqual([0, 10, 100]);
    updates.install();
    expect(calls).toEqual(['check', 'download', 'install']);
  });

  it('says when this is the newest version', async () => {
    const { updates } = setup({ check: async () => null });
    expect(await updates.check()).toMatchObject({ status: 'current', version: '', checkedAt: '2026-12-29T09:00:00.000Z' });
  });

  it('looks by itself at most every six hours, only if allowed, and is quiet when it fails', async () => {
    let on = false;
    const { updates, calls, clock } = setup({}, () => on);
    await updates.checkIfDue();
    expect(calls).toEqual([]);
    on = true;
    await updates.checkIfDue();
    await updates.checkIfDue();
    expect(calls).toEqual(['check']);
    clock.now = new Date('2026-12-29T15:01:00Z');
    await updates.checkIfDue();
    expect(calls).toEqual(['check', 'check']);

    const offline = setup({ check: async () => { throw new Error('net::ERR_INTERNET_DISCONNECTED'); } });
    await offline.updates.checkIfDue();
    expect(offline.updates.state.status).toBe('idle');
  });

  it('explains a failure in plain words, and lets a failed download be tried again', async () => {
    const offline = setup({ check: async () => { throw new Error('net::ERR_INTERNET_DISCONNECTED'); } });
    expect(await offline.updates.check()).toMatchObject({ status: 'error', message: expect.stringMatching(/internet/) });

    let broken = true;
    const { updates } = setup({ download: async () => { if (broken) throw new Error('sha512 checksum mismatch, expected a, got b'); } });
    await updates.check();
    expect(await updates.download()).toMatchObject({ status: 'available', message: expect.stringMatching(/damaged/) });
    broken = false;
    expect(await updates.download()).toMatchObject({ status: 'ready', message: '' });
  });

  it('never installs what has not been downloaded, and does one thing at a time', async () => {
    const { updates, calls } = setup();
    expect(() => updates.install()).toThrow(/downloaded/);
    await Promise.all([updates.check(), updates.check()]);
    await Promise.all([updates.download(), updates.download()]);
    expect(calls).toEqual(['check', 'download']);
    // A later look must not forget a finished download.
    expect(await updates.check()).toMatchObject({ status: 'ready' });
  });

  it('only works in the installed app', async () => {
    const { updates } = setup(null);
    expect(updates.state.status).toBe('unsupported');
    expect(await updates.check()).toMatchObject({ status: 'unsupported' });
  });
});
