import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { addUsage, ZERO_USAGE } from '../agent/claude.js';
import type { RunResult } from '../agent/run.js';
import { runSeed } from '../persona/traits.js';
import { timestamp, writeSession, type Persona, type Session } from '../types/index.js';

export interface SessionPlan {
  url: string;
  task: string;
  model: string;
  effort: string;
  personas: Persona[];
  runs: number;
  seed: number;
  outDir: string;
  now?: Date;
  /** Called once the session directory exists, before the first run. */
  onStart?: (dir: string) => void;
  /** Stop requested: no further runs start. */
  signal?: AbortSignal;
}

/** Runs one persona run into `root`; executeRun in production, a fake in tests. */
export type RunExecutor = (i: {
  persona: Persona;
  n: number;
  seed: number;
  root: string;
}) => Promise<RunResult>;

/**
 * `--runs N` and `--persona a,b,c`: runs sequentially (never in parallel, so model
 * work never overlaps page measurement, A10), each into its own run directory
 * under one session directory with a session.json index (PLAN.md 6.1).
 */
export async function runSession(
  plan: SessionPlan,
  execute: RunExecutor,
  onRun?: (r: RunResult, i: number, total: number) => void,
): Promise<{ dir: string; session: Session }> {
  const id = `${timestamp(plan.now ?? new Date())}-session`;
  const dir = path.join(plan.outDir, id);
  await mkdir(dir, { recursive: true });
  const session: Session = {
    id,
    createdAt: (plan.now ?? new Date()).toISOString(),
    url: plan.url,
    task: plan.task,
    model: plan.model,
    effort: plan.effort,
    seed: plan.seed,
    personas: plan.personas.map((p) => p.name),
    runsPerPersona: plan.runs,
    runs: [],
    totalUsage: ZERO_USAGE,
  };
  await writeSession(dir, session);
  plan.onStart?.(dir);
  const total = plan.personas.length * plan.runs;
  let i = 0;
  for (const persona of plan.personas) {
    for (let n = 1; n <= plan.runs; n++) {
      if (plan.signal?.aborted) break;
      const seed = runSeed(plan.seed, persona.name, n);
      const r = await execute({ persona, n, seed, root: dir });
      session.runs.push({
        runId: r.runId,
        dir: path.relative(dir, r.runDir).split(path.sep).join('/'),
        persona: r.persona ?? persona.name,
        n,
        seed,
        outcome: r.outcome,
        reason: r.reason,
        steps: r.steps,
        personaSeconds: r.personaSeconds,
        usage: r.usage,
      });
      session.totalUsage = addUsage(session.totalUsage, r.usage);
      await writeSession(dir, session); // kept current so an interrupted session is still readable
      onRun?.(r, ++i, total);
    }
  }
  return { dir, session };
}
