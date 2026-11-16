import { ClaudeStepModel, estimateStepCostUsd, formatUsage } from '../agent/claude.js';
import { runOnce, type RunResult } from '../agent/run.js';
import { openSession } from '../browser/open.js';
import { keepAwake } from '../browser/keepAwake.js';
import { currentFacts, detectChip } from '../doctor/facts.js';
import { PLAIN_VISITOR } from '../persona/default.js';
import { createRunDir, DEFAULT_MODEL, StepOutput, type Effort } from '../types/index.js';
import type { Io } from './confirm.js';

export interface RunCommandOptions {
  url: string;
  task: string;
  maxSteps: number;
  maxCost: number;
  model: string;
  effort: Effort;
  outDir: string;
  allowedOrigins: string[];
  yes: boolean;
  headless: boolean;
  allowSleep: boolean;
}

export const RUN_DEFAULTS = {
  maxSteps: 40,
  maxCost: 2,
  model: DEFAULT_MODEL,
  effort: 'medium' as Effort,
  outDir: 'runs',
};

/** `standin run` for the Phase 3 agent: one run, no persona limits. Spends API money. */
export async function runCommand(opts: RunCommandOptions, io: Io): Promise<RunResult | null> {
  const facts = currentFacts();
  if (!facts.env.ANTHROPIC_API_KEY?.trim()) {
    io.err('ANTHROPIC_API_KEY is not set. Export it before running personas (see .env.example).');
    return null;
  }
  const persona = PLAIN_VISITOR;
  const perStep = estimateStepCostUsd(opts.model, persona.device.viewport);
  const upTo = Math.min(opts.maxCost, perStep * opts.maxSteps);
  io.out(
    `This run makes up to ${opts.maxSteps} requests to ${opts.model}. ` +
      `Estimated cost: about $${perStep.toFixed(3)} per step, at most $${upTo.toFixed(2)} ` +
      `(cost cap $${opts.maxCost.toFixed(2)}).`,
  );
  if (!opts.yes && !(await io.confirm('Continue?'))) {
    io.out('Not started.');
    return null;
  }

  const awake = keepAwake({ platform: facts.platform, allowSleep: opts.allowSleep });
  const opened = await openSession({
    device: persona.device,
    allowedOrigins: opts.allowedOrigins,
    headless: opts.headless,
  });
  try {
    const run = await createRunDir({ root: opts.outDir, persona: persona.name, n: 1 });
    const model = new ClaudeStepModel({
      model: opts.model,
      effort: opts.effort,
      schema: StepOutput,
      onUsage: (u, m) => io.out(formatUsage(u, m)),
    });
    const result = await runOnce(
      {
        url: opts.url,
        task: opts.task,
        persona,
        traits: { patienceSeconds: persona.patienceSeconds, readingWpm: persona.readingWpm },
        seed: 0,
        maxSteps: opts.maxSteps,
        maxCostUsd: opts.maxCost,
        effort: opts.effort,
        run,
        platform: {
          os: facts.platform,
          arch: facts.arch,
          chip: detectChip(facts),
          node: facts.nodeVersion,
        },
        cpuSlowdown: null,
      },
      {
        model,
        browser: opened.session,
        log: io.out,
        finish: (trace) => opened.close(trace),
      },
    );
    const u = result.usage;
    io.out(
      `\n${result.outcome}: ${result.reason}\n${result.steps} steps, ` +
        `${u.inputTokens + u.cacheReadTokens + u.cacheWriteTokens} input tokens ` +
        `(${u.cacheReadTokens} cached), ${u.outputTokens} output tokens, $${u.costUsd.toFixed(4)}\n` +
        `Run directory: ${result.runDir}`,
    );
    return result;
  } finally {
    await opened.close();
    awake.stop();
  }
}
