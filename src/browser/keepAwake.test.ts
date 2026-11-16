import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { describe, expect, it, vi } from 'vitest';
import { keepAwake, withKeepAwake } from './keepAwake.js';

function fakeChild() {
  const c = new EventEmitter() as unknown as ChildProcess & { kill: ReturnType<typeof vi.fn> };
  Object.assign(c, { exitCode: null, killed: false });
  c.kill = vi.fn(() => {
    (c as { killed: boolean }).killed = true;
    return true;
  });
  return c;
}

describe('keepAwake', () => {
  it('starts caffeinate only on darwin', () => {
    for (const platform of ['linux', 'win32'] as const) {
      const spawnFn = vi.fn();
      expect(keepAwake({ platform, allowSleep: false, spawnFn }).active).toBe(false);
      expect(spawnFn).not.toHaveBeenCalled();
    }
    const child = fakeChild();
    const spawnFn = vi.fn(() => child);
    const ka = keepAwake({ platform: 'darwin', allowSleep: false, spawnFn, pid: 42 });
    expect(ka.active).toBe(true);
    expect(spawnFn).toHaveBeenCalledWith('caffeinate', ['-i', '-w', '42']);
    ka.stop();
    expect(child.kill).toHaveBeenCalled();
  });

  it('does nothing with --allow-sleep', () => {
    const spawnFn = vi.fn();
    expect(keepAwake({ platform: 'darwin', allowSleep: true, spawnFn }).active).toBe(false);
    expect(spawnFn).not.toHaveBeenCalled();
  });

  it('is cleaned up when the run fails', async () => {
    const child = fakeChild();
    await expect(
      withKeepAwake({ platform: 'darwin', allowSleep: false, spawnFn: () => child }, async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(child.kill).toHaveBeenCalled();
  });

  it('survives caffeinate failing to start', () => {
    const ka = keepAwake({
      platform: 'darwin',
      allowSleep: false,
      spawnFn: () => {
        throw new Error('ENOENT');
      },
    });
    expect(ka.active).toBe(false);
  });
});
