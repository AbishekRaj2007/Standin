import { chromium } from 'playwright';
import { ClaudeStepModel, estimateStepCostUsd, formatUsage } from '../agent/claude.js';
import type { RunResult } from '../agent/run.js';
import { keepAwake } from '../browser/keepAwake.js';
import { currentFacts } from '../doctor/facts.js';
import { loadPersona } from '../persona/load.js';
import { DEFAULT_MODEL, StepOutput, type Effort } from '../types/index.js';
import type { Io } from './confirm.js';
import { executeRun } from './execute.js';

export interface RunCommandOptions {
  url: string;
  task: string;
  persona: string;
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
}

export const RUN_DEFAULTS = {
  persona: 'rush',
  maxSteps: 40,
  maxCost: 2,
  model: DEFAULT_MODEL,
  effort: 'medium' as Effort,
  outDir: 'runs',
};

/** `standin run`: one persona run with its enforced limits. Spends API money. */
export async function runCommand(opts: RunCommandOptions, io: Io): Promise<RunResult | null> {
  const facts = currentFacts();
  if (!facts.env.ANTHROPIC_API_KEY?.trim()) {
    io.err('ANTHROPIC_API_KEY is not set. Export it before running personas (see .env.example).');
    return null;
  }
  const persona = loadPersona(opts.persona);
  const seed = opts.seed ?? Math.floor(Math.random() * 2 ** 31);
  const shot = {
    width: Math.round(persona.device.viewport.width * persona.screenshotScale),
    height: Math.round(persona.device.viewport.height * persona.screenshotScale),
  };
  const perStep = estimateStepCostUsd(opts.model, shot);
  const upTo = Math.min(opts.maxCost, perStep * opts.maxSteps);
  io.out(
    `Persona ${persona.displayName}, seed ${seed}. Up to ${opts.maxSteps} requests to ${opts.model}. ` +
      `Estimated cost: about $${perStep.toFixed(3)} per step, at most $${upTo.toFixed(2)} ` +
      `(cost cap $${opts.maxCost.toFixed(2)}).`,
  );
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
    const result = await executeRun({
      url: opts.url,
      task: opts.task,
      persona,
      seed,
      n: 1,
      root: opts.outDir,
      model,
      effort: opts.effort,
      maxSteps: opts.maxSteps,
      maxCostUsd: opts.maxCost,
      allowedOrigins: opts.allowedOrigins,
      headless: opts.headless,
      facts,
      browser,
      log: io.out,
    });
    const u = result.usage;
    io.out(
      `\n${result.outcome}: ${result.reason}\n${result.steps} steps, ` +
        `${result.personaSeconds.toFixed(0)} simulated seconds, ` +
        `${u.inputTokens + u.cacheReadTokens + u.cacheWriteTokens} input tokens ` +
        `(${u.cacheReadTokens} cached), ${u.outputTokens} output tokens, $${u.costUsd.toFixed(4)}\n` +
        `Run directory: ${result.runDir}`,
    );
    return result;
  } finally {
    await browser.close();
    awake.stop();
  }
}
