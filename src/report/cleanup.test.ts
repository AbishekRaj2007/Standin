import { existsSync } from 'node:fs';
import { readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, it } from 'vitest';
import { cleanupRawData } from './cleanup.js';
import { sessionFromRecordings } from '../../test/support/sessionFromRecordings.js';

it('deletes run folders and keeps the index and reports, but never without a report', async () => {
  const { dir, session } = await sessionFromRecordings([['dead-button-rush', 2]]);
  try {
    await expect(cleanupRawData(dir, session)).rejects.toThrow(/report.html is missing/);
    expect(existsSync(path.join(dir, session.runs[0]!.dir))).toBe(true);

    for (const f of ['report.html', 'report.json', 'report.md', 'report.pdf'])
      await writeFile(path.join(dir, f), 'x');
    const r = await cleanupRawData(dir, session);
    expect(r.removed).toHaveLength(2);
    expect(r.bytesFreed).toBeGreaterThan(0);
    expect((await readdir(dir)).sort()).toEqual([
      'report.html',
      'report.json',
      'report.md',
      'report.pdf',
      'session.json',
    ]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it('never touches a folder outside the session', async () => {
  const { dir, session } = await sessionFromRecordings([['clean-rush', 1]]);
  try {
    await writeFile(path.join(dir, 'report.html'), 'x');
    await writeFile(path.join(dir, 'report.json'), 'x');
    const evil = { ...session, runs: [{ ...session.runs[0]!, dir: '../../etc' }] };
    expect((await cleanupRawData(dir, evil)).removed).toEqual([]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
