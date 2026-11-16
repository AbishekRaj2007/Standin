import { createHash } from 'node:crypto';
import type { Signal } from '../signals/types.js';
import type { Occurrence, RunOutcome, SignalType } from '../types/index.js';

export interface RunSignals {
  runId: string;
  persona: string;
  outcome: RunOutcome;
  /** Last step of the run. */
  lastStep: number;
  signals: Signal[];
}

export interface Cluster {
  id: string;
  page: string;
  type: SignalType;
  target: string;
  occurrences: (Occurrence & { agreement: boolean })[];
  runIds: string[];
  personas: string[];
  /** Occurrences within this many steps of a give-up count as ending the run. */
  endedRun: boolean;
}

export const ENDED_RUN_WINDOW = 3;

/** /projects/12/invite -> /projects/:id/invite, so the same page merges across runs. */
export function normalizePage(page: string): string {
  return (
    page
      .split('/')
      .map((seg) => (/^\d+$|^[0-9a-f-]{16,}$/i.test(seg) ? ':id' : seg))
      .join('/') || '/'
  );
}

export function normalizeTarget(target: string): string {
  return target.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function clusterKey(s: Pick<Signal, 'page' | 'type' | 'target'>): string {
  return `${normalizePage(s.page)}|${s.type}|${normalizeTarget(s.target)}`;
}

function idFor(key: string): string {
  return 'f-' + createHash('sha1').update(key).digest('hex').slice(0, 10);
}

/** Group signals across runs by page, signal type and target (PLAN.md 6.2). */
export function clusterSignals(runs: RunSignals[]): Cluster[] {
  const map = new Map<string, Cluster>();
  for (const run of runs) {
    const gaveUp = run.outcome === 'gave_up' || run.outcome === 'out_of_patience';
    for (const s of run.signals) {
      const key = clusterKey(s);
      let c = map.get(key);
      if (!c) {
        c = {
          id: idFor(key),
          page: normalizePage(s.page),
          type: s.type,
          target: s.target,
          occurrences: [],
          runIds: [],
          personas: [],
          endedRun: false,
        };
        map.set(key, c);
      }
      c.occurrences.push({
        runId: run.runId,
        persona: run.persona,
        step: s.step,
        signalType: s.type,
        quote: s.quote,
        agreement: s.agreement ?? false,
      });
      if (!c.runIds.includes(run.runId)) c.runIds.push(run.runId);
      if (!c.personas.includes(run.persona)) c.personas.push(run.persona);
      if (gaveUp && (s.type === 'gave_up' || run.lastStep - s.step < ENDED_RUN_WINDOW))
        c.endedRun = true;
    }
  }
  return [...map.values()];
}
