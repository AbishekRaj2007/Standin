import { chromium } from 'playwright';
import { ClaudeStepModel, estimateStepCostUsd, formatUsage } from '../agent/claude.js';
import { keepAwake } from '../browser/keepAwake.js';
import { currentFacts } from '../doctor/facts.js';
import { loadPersona } from '../persona/load.js';
import {
  DEFAULT_MODEL,
  StepOutput,
  type Effort,
  type Persona,
  type Session,
  readSession,
} from '../types/index.js';
import type { Io } from './confirm.js';
import { executeRun } from './execute.js';
import { runSession } from './session.js';
import { reportCommand } from './reportCommand.js';
import { WriteUpBatch } from '../report/writeups.js';
import { buildViewer } from '../viewer/build.js';
import { cleanupRawData, exportReport, formatBytes } from '../report/index.js';
import { openReport } from './open.js';
import {
  apiKeyProblem,
  capMessage,
  isRemoteTarget,
  PERMISSION_NOTICE,
  reachProblem,
  targetProblem,
} from './guards.js';
import { withReset } from './reset.js';

export interface RunCommandOptions {
  url: string;
  task: string;
  personas: string[];
  runs: number;
  seed: number | undefined;
  maxSteps: number;
  maxCost: number;
  model: string;
  effort: Effort;
  outDir: string;
  allowedOrigins: string[];
  yes: boolean;
  headless: boolean;
  allowSleep: boolean;
  slowLoadMs?: number;
  storageState?: string;
  /** One extra Claude call per session for finding write-ups (PLAN.md 6.5). */
  writeUps?: boolean;
  /**
   * Keep screenshots, step logs and traces after the session. By default they are
   * deleted once report.html (self-contained), report.md and report.pdf exist.
   */
  keepRaw?: boolean;
  /** Shell command run before each run so every run starts from the same data (PLAN.md 9.4). */
  reset?: string;
  /** report.html options (PLAN.md 7.7, 7.8). */
  viewer?: { bundle: boolean; open: boolean };
  /** Called with the session directory as soon as it exists (used by standin ui). */
  onSessionStart?: (dir: string) => void;
  /** Stops the session: the current run ends before its next step and no more start. */
  signal?: AbortSignal;
}

export const RUN_DEFAULTS = {
  persona: 'rush',
  runs: 1,
  maxSteps: 40,
  maxCost: 2,
  model: DEFAULT_MODEL,
  effort: 'medium' as Effort,
  outDir: 'runs',
};

export interface CostPlan {
  runs: number;
  perStepUsd: number;
  maxUsd: number;
}

/** Upper bound for a session: every run hits its step cap or its cost cap. */
export function planCost(
  personas: Persona[],
  runs: number,
  model: string,
  maxSteps: number,
  maxCost: number,
): CostPlan {
  let maxUsd = 0;
  let perStep = 0;
  for (const p of personas) {
    const shot = {
      width: Math.round(p.device.viewport.width * p.screenshotScale),
      height: Math.round(p.device.viewport.height * p.screenshotScale),
    };
    const step = estimateStepCostUsd(model, shot);
    perStep = Math.max(perStep, step);
    maxUsd += runs * Math.min(maxCost, step * maxSteps);
  }
  return { runs: personas.length * runs, perStepUsd: perStep, maxUsd };
}

export interface RunCommandResult {
  dir: string;
  session: Session;
}

/** `standin run`: personas x runs, sequentially, into one session. Spends API money. */
export async function runCommand(
  opts: RunCommandOptions,
  io: Io,
): Promise<RunCommandResult | null> {
  const facts = currentFacts();
  const problem =
    targetProblem(opts.url, opts.allowedOrigins) ??
    apiKeyProblem(facts.env, facts.anthropicProfile) ??
    (await reachProblem(opts.url));
  if (problem) {
    io.err(problem);
    return null;
  }
  const personas = opts.personas.map((p) => loadPersona(p));
  const seed = opts.seed ?? Math.floor(Math.random() * 2 ** 31);
  const plan = planCost(personas, opts.runs, opts.model, opts.maxSteps, opts.maxCost);
  io.out(
    `${plan.runs} run(s): ${personas.map((p) => p.displayName).join(', ')} x ${opts.runs}, seed ${seed}.\n` +
      `Each step is one request to ${opts.model}, about $${plan.perStepUsd.toFixed(3)}. ` +
      `At most $${plan.maxUsd.toFixed(2)} in total (step cap ${opts.maxSteps}, ` +
      `cost cap $${opts.maxCost.toFixed(2)} per run); usually much less.`,
  );
  if (isRemoteTarget(opts.url)) io.out(`Testing ${new URL(opts.url).host}. ${PERMISSION_NOTICE}`);
  if (!opts.yes && !(await io.confirm('Continue?'))) {
    io.out('Not started.');
    return null;
  }

  const awake = keepAwake({ platform: facts.platform, allowSleep: opts.allowSleep });
  const browser = await chromium.launch({ headless: opts.headless });
  try {
    const model = new ClaudeStepModel({
      model: opts.model,
      effort: opts.effort,
      schema: StepOutput,
      onUsage: (u, m) => io.out(formatUsage(u, m)),
    });
    const result = await runSession(
      {
        url: opts.url,
        task: opts.task,
        model: opts.model,
        effort: opts.effort,
        personas,
        runs: opts.runs,
        seed,
        outDir: opts.outDir,
        ...(opts.onSessionStart ? { onStart: opts.onSessionStart } : {}),
        ...(opts.signal ? { signal: opts.signal } : {}),
      },
      withReset(opts.reset, ({ persona, n, seed: s, root }) => {
        io.out(`\n=== ${persona.displayName}, run ${n} of ${opts.runs} ===`);
        return executeRun({
          url: opts.url,
          task: opts.task,
          persona,
          seed: s,
          n,
          root,
          model,
          effort: opts.effort,
          maxSteps: opts.maxSteps,
          maxCostUsd: opts.maxCost,
          allowedOrigins: opts.allowedOrigins,
          headless: opts.headless,
          facts,
          browser,
          log: io.out,
          ...(opts.signal ? { signal: opts.signal } : {}),
          ...(opts.storageState ? { storageState: opts.storageState } : {}),
        });
      }),
      (r, i, total) => {
        io.out(
          `--- run ${i}/${total}: ${r.outcome} (${r.reason}) in ${r.steps} steps, ` +
            `${r.personaSeconds.toFixed(0)} simulated s, $${r.usage.costUsd.toFixed(4)}`,
        );
        const cap = capMessage(r.outcome, r.reason);
        if (cap) io.out(cap);
      },
    );
    io.out('');
    let html = '';
    const keepRaw = opts.keepRaw ?? false;
    const report = await reportCommand(
      result.dir,
      {
        ...(opts.slowLoadMs ? { slowLoadMs: opts.slowLoadMs } : {}),
        buildViewer: async (d, report) =>
          (html = await buildViewer(d, report, {
            // Without raw data the report must carry its own screenshots.
            bundle: !keepRaw || (opts.viewer?.bundle ?? false),
            ...(opts.slowLoadMs ? { slowLoadMs: opts.slowLoadMs } : {}),
          })),
        writeUpModel:
          opts.writeUps === false || opts.signal?.aborted
            ? null
            : new ClaudeStepModel({
                model: opts.model,
                effort: 'low',
                schema: WriteUpBatch,
                onUsage: (u, m) => io.out(formatUsage(u, m)),
              }),
      },
      io,
    );
    if (!keepRaw) {
      try {
        await exportReport(result.dir, report, { md: true, pdf: true });
        const { bytesFreed } = await cleanupRawData(result.dir, await readSession(result.dir));
        io.out(
          `Deleted screenshots, step logs and traces (${formatBytes(bytesFreed)}). Kept report.html, report.pdf and report.md. Use --keep-raw to keep them.`,
        );
      } catch (err) {
        io.err(`Raw data was kept: ${(err as Error).message}`);
      }
    }
    if (html && (opts.viewer?.open ?? true)) openReport(html);
    return result;
  } finally {
    await browser.close();
    awake.stop();
  }
}
