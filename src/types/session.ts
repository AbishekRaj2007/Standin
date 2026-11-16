import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { RunOutcome, Usage } from './event.js';

export const SESSION_FILE = 'session.json';

export const SessionRun = z.object({
  runId: z.string(),
  /** Relative to the session directory. */
  dir: z.string(),
  persona: z.string(),
  n: z.number().int().positive(),
  seed: z.number().int(),
  outcome: RunOutcome,
  reason: z.string(),
  steps: z.number().int().nonnegative(),
  personaSeconds: z.number().nonnegative(),
  usage: Usage,
});
export type SessionRun = z.infer<typeof SessionRun>;

export const Session = z.object({
  id: z.string(),
  createdAt: z.string(),
  url: z.string(),
  task: z.string(),
  model: z.string(),
  effort: z.string(),
  seed: z.number().int(),
  personas: z.array(z.string()),
  runsPerPersona: z.number().int().positive(),
  runs: z.array(SessionRun),
  totalUsage: Usage,
});
export type Session = z.infer<typeof Session>;

export async function writeSession(dir: string, s: Session): Promise<void> {
  await writeFile(path.join(dir, SESSION_FILE), JSON.stringify(Session.parse(s), null, 2) + '\n');
}

export async function readSession(dir: string): Promise<Session> {
  const file = path.join(dir, SESSION_FILE);
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch {
    throw new Error(`${dir} is not a session directory (no ${SESSION_FILE})`);
  }
  return Session.parse(JSON.parse(text));
}
