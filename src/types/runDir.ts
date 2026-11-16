import { mkdir } from 'node:fs/promises';
import path from 'node:path';

export const SHOTS_DIR = 'shots';

/** Filesystem-safe on every platform: no colons (Windows). */
export function timestamp(date: Date): string {
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return (
    `${date.getUTCFullYear()}${p(date.getUTCMonth() + 1)}${p(date.getUTCDate())}` +
    `-${p(date.getUTCHours())}${p(date.getUTCMinutes())}${p(date.getUTCSeconds())}`
  );
}

export interface RunDirOptions {
  root: string;
  persona: string;
  n: number;
  now?: Date;
}

export interface RunDir {
  id: string;
  dir: string;
  shotsDir: string;
}

/** Creates `<root>/<timestamp>-<persona>-<n>/shots/`. */
export async function createRunDir(opts: RunDirOptions): Promise<RunDir> {
  const id = `${timestamp(opts.now ?? new Date())}-${opts.persona}-${opts.n}`;
  const dir = path.join(opts.root, id);
  const shotsDir = path.join(dir, SHOTS_DIR);
  await mkdir(shotsDir, { recursive: true });
  return { id, dir, shotsDir };
}

export function shotName(step: number, suffix = ''): string {
  return `${String(step).padStart(4, '0')}${suffix}.png`;
}
