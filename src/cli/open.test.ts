import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { describe, expect, it, vi } from 'vitest';
import { openCommand, openReport } from './open.js';

describe('openReport', () => {
  it('uses the platform command', () => {
    expect(openCommand('darwin', 'r.html')).toEqual(['open', ['r.html']]);
    expect(openCommand('win32', 'r.html')).toEqual(['cmd', ['/c', 'start', '""', 'r.html']]);
    expect(openCommand('linux', 'r.html')).toEqual(['xdg-open', ['r.html']]);
    expect(openCommand('aix', 'r.html')).toBeNull();
  });
  it('never throws', () => {
    const child = Object.assign(new EventEmitter(), { unref: vi.fn() }) as unknown as ChildProcess;
    const spawnFn = vi.fn(() => child);
    expect(openReport('r.html', 'linux', spawnFn)).toBe(true);
    expect(spawnFn).toHaveBeenCalledWith('xdg-open', ['r.html']);
    expect(
      openReport('r.html', 'darwin', () => {
        throw new Error('ENOENT');
      }),
    ).toBe(false);
  });
});
