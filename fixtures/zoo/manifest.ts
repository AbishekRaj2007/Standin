import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { SignalType } from '../../src/types/signal.js';
import { DEFECT_IDS } from './defectIds.js';

export const ZOO_TASKS = {
  signup: 'Sign up for an account',
  project: 'Sign up and create your first project',
  invite: 'Sign up, create a project and invite a teammate (use teammate@example.com)',
} as const;

export const DefectEntry = z.object({
  id: z.enum(DEFECT_IDS),
  description: z.string(),
  /** URL path patterns where its signals land; `:id` matches one segment. */
  pages: z.array(z.string().startsWith('/')).min(1),
  task: z.enum(['signup', 'project', 'invite']),
  signals: z.array(SignalType).min(1),
  personas: z.array(z.string()).min(1),
});
export type DefectEntry = z.infer<typeof DefectEntry>;

export const DefectManifest = z
  .array(DefectEntry)
  .refine((list) => new Set(list.map((d) => d.id)).size === list.length, 'duplicate defect id');

export function loadManifest(file = new URL('./defects.json', import.meta.url)): DefectEntry[] {
  return DefectManifest.parse(JSON.parse(readFileSync(file, 'utf8')));
}

export function pathMatches(pattern: string, path: string): boolean {
  const re = new RegExp(
    '^' + pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/:[a-z]+/gi, '[^/]+') + '/?$',
  );
  return re.test(path);
}

export const MatrixRow = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  defects: z.array(z.enum(DEFECT_IDS)),
  task: z.enum(['signup', 'project', 'invite']),
});
export type MatrixRow = z.infer<typeof MatrixRow>;

export const Matrix = z
  .array(MatrixRow)
  .refine((rows) => new Set(rows.map((r) => r.id)).size === rows.length, 'duplicate row id')
  .refine((rows) => rows.some((r) => r.defects.length === 0), 'needs a clean row');

export function loadMatrix(file = new URL('./matrix.json', import.meta.url)): MatrixRow[] {
  return Matrix.parse(JSON.parse(readFileSync(file, 'utf8')));
}
