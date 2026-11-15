import { existsSync } from 'node:fs';
import { readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import type { Session } from '../types/index.js';

/** What stays in a session folder after cleanup: the index and the reports. */
export const KEPT_FILES = ['session.json', 'report.json', 'report.html', 'report.md', 'report.pdf'];

async function sizeOf(p: string): Promise<number> {
  const s = await stat(p).catch(() => null);
  if (!s) return 0;
  if (!s.isDirectory()) return s.size;
  let total = 0;
  for (const e of await readdir(p)) total += await sizeOf(path.join(p, e));
  return total;
}

function inside(root: string, target: string): boolean {
  const rel = path.relative(root, target);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/**
 * Deletes a session's raw data (each run's screenshots, events.jsonl and
 * trace.zip) and keeps the index and the reports. Only run folders listed in
 * session.json, inside the session folder, are touched. Call it only after the
 * self-contained reports have been written: after this, the report can no
 * longer be rebuilt from events.
 */
export async function cleanupRawData(
  sessionDir: string,
  session: Session,
): Promise<{ removed: string[]; bytesFreed: number }> {
  const root = path.resolve(sessionDir);
  for (const required of ['report.html', 'report.json']) {
    if (!existsSync(path.join(root, required)))
      throw new Error(
        `Not cleaning up ${root}: ${required} is missing, so nothing would be left to read.`,
      );
  }
  const removed: string[] = [];
  let bytesFreed = 0;
  for (const run of session.runs) {
    const dir = path.resolve(root, run.dir);
    if (!inside(root, dir) || !existsSync(dir)) continue;
    bytesFreed += await sizeOf(dir);
    await rm(dir, { recursive: true, force: true });
    removed.push(run.dir);
  }
  return { removed, bytesFreed };
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
