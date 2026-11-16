import path from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { detectAll, type DetectOptions } from '../signals/index.js';
import {
  Finding,
  readEvents,
  readSession,
  type Event,
  type Session,
  type SignalType,
  type WriteUp,
} from '../types/index.js';
import { clusterSignals, type Cluster, type RunSignals } from './cluster.js';
import { compareFindings, severityOf } from './severity.js';

export const REPORT_FILE = 'report.json';

export const RunSummary = z.object({
  runId: z.string(),
  dir: z.string(),
  persona: z.string(),
  outcome: z.string(),
  reason: z.string(),
  steps: z.number().int().nonnegative(),
  costUsd: z.number().nonnegative(),
});

export const Report = z.object({
  simulated: z.literal(true),
  note: z.string(),
  sessionId: z.string(),
  url: z.string(),
  task: z.string(),
  model: z.string(),
  totalRuns: z.number().int().nonnegative(),
  completion: z.record(z.string(), z.object({ done: z.number().int(), total: z.number().int() })),
  runs: z.array(RunSummary),
  findings: z.array(Finding),
  totalCostUsd: z.number().nonnegative(),
});
export type Report = z.infer<typeof Report>;

export const REPORT_NOTE =
  'Simulated. These findings come from AI personas, not real users. Each one is a hypothesis to check against its replay.';

const LABEL: Record<SignalType, string> = {
  dead_click: 'Dead click',
  repeat_click: 'Repeated clicks',
  backtrack: 'Backtracking',
  loop: 'Navigation loop',
  slow_load: 'Slow load',
  error: 'Error',
  small_tap_target: 'Small tap target',
  close_reads: 'Repeated close reading',
  expectation_mismatch: 'Did not do what the persona expected',
  unknown_term: 'Unfamiliar term',
  gave_up: 'Gave up',
};

export function summarize(c: Cluster, totalRuns: number): string {
  const runs = c.runIds.length;
  return `${LABEL[c.type]}: "${c.target}" on ${c.page}, in ${runs} of ${totalRuns} simulated run${totalRuns === 1 ? '' : 's'} (${c.personas.join(', ')}).`;
}

export function toFinding(c: Cluster, totalRuns: number, writeUp: WriteUp | null = null): Finding {
  const share = totalRuns ? c.runIds.length / totalRuns : 0;
  const agreement = c.occurrences.some((o) => o.agreement);
  return Finding.parse({
    id: c.id,
    simulated: true,
    page: c.page,
    target: c.target,
    signalTypes: [c.type],
    severity: severityOf({ endedRun: c.endedRun, share, agreement }),
    endedRun: c.endedRun,
    agreement,
    confidence: { runsAffected: c.runIds.length, totalRuns, share },
    personas: c.personas,
    occurrences: c.occurrences.map(({ agreement: _a, ...o }) => o),
    summary: summarize(c, totalRuns),
    writeUp,
  });
}

export interface LoadedRun {
  runId: string;
  dir: string;
  persona: string;
  events: Event[];
}

export async function loadRuns(sessionDir: string, session: Session): Promise<LoadedRun[]> {
  const out: LoadedRun[] = [];
  for (const r of session.runs) {
    out.push({
      runId: r.runId,
      dir: r.dir,
      persona: r.persona,
      events: await readEvents(path.join(sessionDir, r.dir)),
    });
  }
  return out;
}

/** Signals, clusters and ranked findings from events alone (CLAUDE.md rule 5). */
export function buildReport(session: Session, runs: LoadedRun[], opts: DetectOptions = {}): Report {
  const runSignals: RunSignals[] = runs.map((r) => {
    const end = r.events.find((e) => e.kind === 'end');
    const steps = r.events.filter((e) => e.kind === 'step');
    return {
      runId: r.runId,
      persona: r.persona,
      outcome: end?.kind === 'end' ? end.outcome : 'error',
      lastStep: steps.at(-1)?.kind === 'step' ? (steps.at(-1) as { step: number }).step : 0,
      signals: detectAll(r.events, opts),
    };
  });
  const total = runs.length;
  const findings = clusterSignals(runSignals)
    .map((c) => toFinding(c, total))
    .sort((a, b) =>
      compareFindings(
        { ...a, share: a.confidence.share, occurrences: a.occurrences.length },
        { ...b, share: b.confidence.share, occurrences: b.occurrences.length },
      ),
    );
  const completion: Report['completion'] = {};
  const summaries = runs.map((r) => {
    const end = r.events.find((e) => e.kind === 'end');
    const outcome = end?.kind === 'end' ? end.outcome : 'error';
    const c = (completion[r.persona] ??= { done: 0, total: 0 });
    c.total++;
    if (outcome === 'done') c.done++;
    return {
      runId: r.runId,
      dir: r.dir,
      persona: r.persona,
      outcome,
      reason: end?.kind === 'end' ? end.reason : 'no end event',
      steps: end?.kind === 'end' ? end.steps : 0,
      costUsd: end?.kind === 'end' ? end.totalUsage.costUsd : 0,
    };
  });
  return Report.parse({
    simulated: true,
    note: REPORT_NOTE,
    sessionId: session.id,
    url: session.url,
    task: session.task,
    model: session.model,
    totalRuns: total,
    completion,
    runs: summaries,
    findings,
    totalCostUsd: summaries.reduce((s, r) => s + r.costUsd, 0),
  });
}

export async function writeReport(sessionDir: string, report: Report): Promise<string> {
  const file = path.join(sessionDir, REPORT_FILE);
  await writeFile(file, JSON.stringify(Report.parse(report), null, 2) + '\n');
  return file;
}

export async function readReport(sessionDir: string): Promise<Report> {
  return Report.parse(JSON.parse(await readFile(path.join(sessionDir, REPORT_FILE), 'utf8')));
}

export async function reportFromDisk(
  sessionDir: string,
  opts: DetectOptions = {},
): Promise<Report> {
  const session = await readSession(sessionDir);
  return buildReport(session, await loadRuns(sessionDir, session), opts);
}
