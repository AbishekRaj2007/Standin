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
  /** URL path pattern; `:id` matches one segment. */
  page: z.string().startsWith('/'),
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
