/**
 * `standin score` / `pnpm score` (PLAN.md 8.2): runs the personas against every
 * row of the zoo matrix, stores sessions under scores/<date>/, and writes
 * summary.json. Spends the most API money of any command: it prints the plan
 * and an estimate first and asks.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { ClaudeStepModel, formatUsage } from '../../src/agent/claude.js';
import { keepAwake } from '../../src/browser/keepAwake.js';
import { consoleIo, type Io } from '../../src/cli/confirm.js';
import { executeRun } from '../../src/cli/execute.js';
import { reportCommand } from '../../src/cli/reportCommand.js';
import { planCost } from '../../src/cli/runCommand.js';
import { runSession } from '../../src/cli/session.js';
import { currentFacts } from '../../src/doctor/facts.js';
import { apiKeyProblem } from '../../src/cli/guards.js';
import { loadPersona } from '../../src/persona/load.js';
import { WriteUpBatch } from '../../src/report/writeups.js';
import {
  computeMetrics,
  formatScoreTable,
  type PlantedDefect,
  type RowResult,
} from '../../src/score/index.js';
import { DEFAULT_MODEL, StepOutput, type Effort } from '../../src/types/index.js';
import { buildViewer } from '../../src/viewer/build.js';
import { loadManifest, loadMatrix, ZOO_TASKS, type MatrixRow } from './manifest.js';
import { startZoo } from './server.js';

export interface ScoreOptions {
  rows?: string[];
  personas: string[];
  runs: number;
  model: string;
  effort: Effort;
  maxSteps: number;
  maxCost: number;
  seed: number;
  outDir: string;
  /** Measured cost of one run (PLAN.md 3.6); when absent the estimate is used. */
  costPerRun?: number;
  dryRun: boolean;
  yes: boolean;
  writeUps: boolean;
  allowSleep: boolean;
  now?: Date;
}

export const SCORE_DEFAULTS = {
  personas: ['rush', 'asha', 'signal'],
  runs: 2,
  model: DEFAULT_MODEL,
  effort: 'medium' as Effort,
  maxSteps: 40,
  maxCost: 2,
  seed: 1,
  outDir: 'scores',
};

export interface ScorePlan {
  rows: MatrixRow[];
  totalRuns: number;
  estimateUsd: number;
  upperBoundUsd: number;
  measured: boolean;
  dir: string;
}

export function scorePlan(opts: ScoreOptions): ScorePlan {
  const all = loadMatrix();
  const rows = opts.rows?.length ? all.filter((r) => opts.rows!.includes(r.id)) : all;
  const unknown = (opts.rows ?? []).filter((id) => !all.some((r) => r.id === id));
  if (unknown.length)
    throw new Error(
      `Unknown matrix row(s): ${unknown.join(', ')}. Known: ${all.map((r) => r.id).join(', ')}`,
    );
  const personas = opts.personas.map((p) => loadPersona(p));
  const totalRuns = rows.length * personas.length * opts.runs;
  const cost = planCost(personas, opts.runs, opts.model, opts.maxSteps, opts.maxCost);
  const upperBoundUsd = rows.length * cost.maxUsd;
  // Without a measured cost per run, assume a typical run uses 15 steps.
  const perRun = opts.costPerRun ?? cost.perStepUsd * 15;
  const date = (opts.now ?? new Date()).toISOString().slice(0, 10);
  return {
    rows,
    totalRuns,
    estimateUsd: totalRuns * perRun,
    upperBoundUsd,
    measured: opts.costPerRun !== undefined,
    dir: path.join(opts.outDir, date),
  };
}

export function formatPlan(plan: ScorePlan, opts: ScoreOptions): string {
  const lines = [
    `Zoo score plan: ${plan.rows.length} row(s) x ${opts.personas.length} persona(s) x ${opts.runs} run(s) = ${plan.totalRuns} runs on ${opts.model}`,
  ];
  for (const r of plan.rows)
    lines.push(`  ${r.id.padEnd(18)} ${r.defects.join(', ') || '(clean)'} -- task: ${r.task}`);
  lines.push(
    `Estimated cost: $${plan.estimateUsd.toFixed(2)} ` +
      (plan.measured
        ? '(from the measured cost per run)'
        : '(not measured yet: pass --cost-per-run from a real run)') +
      `; at most $${plan.upperBoundUsd.toFixed(2)} if every run hits its caps.`,
  );
  lines.push(`Sessions go to ${plan.dir}/`);
  return lines.join('\n');
}

export async function runScore(opts: ScoreOptions, io: Io = consoleIo): Promise<string | null> {
  const plan = scorePlan(opts);
  io.out(formatPlan(plan, opts));
  if (opts.dryRun) return null;
  const facts = currentFacts();
  const keyProblem = apiKeyProblem(facts.env, facts.anthropicProfile);
  if (keyProblem) {
    io.err(keyProblem);
    return null;
  }
  if (!opts.yes && !(await io.confirm('Continue?'))) {
    io.out('Not started.');
    return null;
  }

  const manifest = loadManifest();
  const personas = opts.personas.map((p) => loadPersona(p));
  await mkdir(plan.dir, { recursive: true });
  const awake = keepAwake({ platform: facts.platform, allowSleep: opts.allowSleep });
  const browser = await chromium.launch();
  const results: RowResult[] = [];
  try {
    const model = new ClaudeStepModel({
      model: opts.model,
      effort: opts.effort,
      schema: StepOutput,
      onUsage: (u, m) => io.out(formatUsage(u, m)),
    });
    for (const row of plan.rows) {
      io.out(`\n##### row ${row.id}: ${row.defects.join(', ') || 'clean'}`);
      const zoo = await startZoo({ port: 0, defects: row.defects });
      try {
        const task = ZOO_TASKS[row.task];
        const { dir } = await runSession(
          {
            url: zoo.url,
            task,
            model: opts.model,
            effort: opts.effort,
            personas,
            runs: opts.runs,
            seed: opts.seed,
            outDir: path.join(plan.dir, row.id),
          },
          ({ persona, n, seed, root }) => {
            zoo.reset();
            return executeRun({
              url: zoo.url,
              task,
              persona,
              seed,
              n,
              root,
              model,
              effort: opts.effort,
              maxSteps: opts.maxSteps,
              maxCostUsd: opts.maxCost,
              allowedOrigins: [],
              headless: true,
              facts,
              browser,
              log: io.out,
            });
          },
        );
        const report = await reportCommand(
          dir,
          {
            writeUpModel: opts.writeUps
              ? new ClaudeStepModel({ model: opts.model, effort: 'low', schema: WriteUpBatch })
              : null,
            buildViewer: (d, r) => buildViewer(d, r),
          },
          io,
        );
        const defects: PlantedDefect[] = manifest.filter((d) => row.defects.includes(d.id));
        results.push({ rowId: row.id, defects, report, sessionDir: dir });
      } finally {
        await zoo.close();
      }
    }
  } finally {
    await browser.close();
    awake.stop();
  }
  const summary = computeMetrics(results, path.basename(plan.dir));
  const file = path.join(plan.dir, 'summary.json');
  await writeFile(file, JSON.stringify(summary, null, 2) + '\n');
  io.out('\n' + formatScoreTable(summary) + `\n\nSummary: ${file}`);
  return file;
}
