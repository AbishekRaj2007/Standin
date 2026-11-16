import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRunDir, shotName, timestamp } from './runDir.js';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'standin-runs-'));
});
afterEach(async () => rm(root, { recursive: true, force: true }));

describe('run directory', () => {
  it('creates <timestamp>-<persona>-<n>/shots', async () => {
    const now = new Date(Date.UTC(2026, 10, 16, 9, 5, 7));
    const run = await createRunDir({ root, persona: 'rush', n: 2, now });
    expect(run.id).toBe('20261116-090507-rush-2');
    expect(run.dir).toBe(path.join(root, run.id));
    expect((await stat(run.shotsDir)).isDirectory()).toBe(true);
  });
  it('timestamps contain no colons', () => {
    expect(timestamp(new Date())).not.toContain(':');
  });
  it('names shots by zero-padded step', () => {
    expect(shotName(1)).toBe('0001.png');
    expect(shotName(12, '-close')).toBe('0012-close.png');
  });
});
