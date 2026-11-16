import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { BrowserDriver } from '../browser/session.js';
import { toMeasurements } from '../browser/session.js';
import {
  appendEvent,
  shotName,
  type Action,
  type ChangeReport,
  type Effort,
  type EndEvent,
  type PatienceLevel,
  type Persona,
  type RunDir,
  type RunOutcome,
  type StartEvent,
  type Traits,
  type Usage,
} from '../types/index.js';
import { addUsage, ZERO_USAGE, type ModelImage, type StepModel } from './claude.js';
import { buildStepPrompt, buildSystemPrompt } from './context.js';
import { decideStep } from './decide.js';
import { capNotes } from './notes.js';

export interface RunConfig {
  url: string;
  task: string;
  persona: Persona;
  traits: Traits;
  seed: number;
  maxSteps: number;
  maxCostUsd: number;
  effort: Effort;
  run: RunDir;
  platform: StartEvent['platform'];
  cpuSlowdown: number | null;
}

/** Seconds a step costs the persona, given what happened (PLAN.md 4.2). */
export type ChargeFn = (i: {
  action: Action;
  realElapsedMs: number;
  regionWordCount: number | null;
  traits: Traits;
  persona: Persona;
}) => number;

export interface Sight {
  /** Downscale the full-resolution screenshot to what the persona sees (PLAN.md 4.4). */
  shrink(png: Buffer, scale: number): Promise<{ png: Buffer; width: number; height: number }>;
}

export interface RunDeps {
  model: StepModel;
  browser: BrowserDriver;
  /** Time-cost model. Without one, steps cost the persona nothing. */
  charge?: ChargeFn;
  /** Downscaling. Without one, the persona sees the full-resolution screenshot. */
  sight?: Sight;
  now?: () => Date;
  log?: (line: string) => void;
  /** Called once at the end with the trace path, e.g. to stop Playwright tracing. */
  finish?: (tracePath: string) => Promise<void>;
  /** Stop requested by the person; checked before each step. */
  signal?: AbortSignal;
}

export interface RunResult {
  persona?: string;
  outcome: RunOutcome;
  reason: string;
  steps: number;
  usage: Usage;
  personaSeconds: number;
  runId: string;
  runDir: string;
}

export function patienceLevel(remaining: number, budget: number): PatienceLevel {
  if (remaining <= 0) return 'gone';
  const share = remaining / budget;
  if (share > 0.5) return 'fine';
  if (share > 0.2) return 'restless';
  return 'about_to_leave';
}

/** observe, decide, act, record, repeat (PLAN.md 3.5). Sequential by design (A10). */
export async function runOnce(cfg: RunConfig, deps: RunDeps): Promise<RunResult> {
  const now = deps.now ?? (() => new Date());
  const log = deps.log ?? (() => {});
  const charge = deps.charge ?? (() => 0);
  const p = cfg.persona;
  const scale = deps.sight ? p.screenshotScale : 1;
  const budget = cfg.traits.patienceSeconds;

  let usage: Usage = ZERO_USAGE;
  let personaSeconds = 0;
  let notes = '';
  let lastAction: Action | null = null;
  let lastExpectation: string | null = null;
  let lastChange: ChangeReport | null = null;
  let closeUp: Buffer | null = null;
  let steps = 0;
  let outcome: RunOutcome = 'step_cap';
  let reason = `reached the step cap of ${cfg.maxSteps}`;
  let system: string | null = null;

  await appendEvent(cfg.run.dir, {
    kind: 'start',
    runId: cfg.run.id,
    at: now().toISOString(),
    url: cfg.url,
    task: cfg.task,
    persona: p,
    traits: cfg.traits,
    seed: cfg.seed,
    cpuSlowdown: cfg.cpuSlowdown,
    model: deps.model.model,
    effort: cfg.effort,
    platform: cfg.platform,
  });

  try {
    // The first page load is real waiting, charged like any other wait.
    const t0 = Date.now();
    await deps.browser.goto(cfg.url);
    personaSeconds += charge({
      action: { type: 'wait', seconds: 0 },
      realElapsedMs: Date.now() - t0,
      regionWordCount: null,
      traits: cfg.traits,
      persona: p,
    });

    for (let step = 1; step <= cfg.maxSteps; step++) {
      if (deps.signal?.aborted) {
        outcome = 'stopped';
        reason = 'stopped by you';
        break;
      }
      const obs = await deps.browser.observe();
      const shot = shotName(step);
      await writeFile(path.join(cfg.run.shotsDir, shot), obs.png);
      const seen = deps.sight
        ? await deps.sight.shrink(obs.png, scale)
        : { png: obs.png, width: obs.viewport.width, height: obs.viewport.height };
      const shotSize = { width: seen.width, height: seen.height };
      system ??= buildSystemPrompt({
        persona: p,
        task: cfg.task,
        shotWidth: shotSize.width,
        shotHeight: shotSize.height,
      });

      const images: ModelImage[] = closeUp
        ? [{ png: closeUp }, { png: seen.png }]
        : [{ png: seen.png }];
      const decision = await decideStep(
        deps.model,
        {
          system,
          stepText: buildStepPrompt({
            step,
            notes,
            lastAction,
            lastExpectation,
            change: lastChange,
            patience: patienceLevel(budget - personaSeconds, budget),
            closeRead: closeUp !== null,
          }),
          shot: shotSize,
        },
        images,
      );
      usage = addUsage(usage, decision.usage);
      const out = decision.output;
      const action = out.action;
      log(`step ${step}: ${out.thought}\n  -> ${describe(action)}`);

      const result =
        action.type === 'give_up' || action.type === 'done'
          ? null
          : await deps.browser.act(action, scale);
      const m = toMeasurements(obs, result, p.device.isMobile);

      let closeShot: string | null = null;
      closeUp = null;
      if (result?.region) {
        closeShot = shotName(step, '-close');
        await writeFile(path.join(cfg.run.shotsDir, closeShot), result.region.png);
        closeUp = result.region.png;
      }

      // Model time is never charged (A10): only what happened in the browser.
      const seconds = charge({
        action,
        realElapsedMs: result?.elapsedMs ?? 0,
        regionWordCount: m.regionWordCount,
        traits: cfg.traits,
        persona: p,
      });
      personaSeconds += seconds;
      const remaining = budget - personaSeconds;
      steps = step;

      await appendEvent(cfg.run.dir, {
        kind: 'step',
        step,
        at: now().toISOString(),
        screenshot: `shots/${shot}`,
        screenshotScale: scale,
        closeReadShot: closeShot ? `shots/${closeShot}` : null,
        output: out,
        measurements: m,
        usage: decision.usage,
        modelMs: decision.modelMs,
        retries: decision.retries,
        personaSeconds: seconds,
        patienceRemaining: remaining,
        patienceLevel: patienceLevel(remaining, budget),
      });

      notes = capNotes(out.notes, p.notesCap);
      lastAction = action;
      lastExpectation = out.expectation;
      lastChange = m.change;

      if (action.type === 'done') {
        outcome = 'done';
        reason = action.summary;
        break;
      }
      if (action.type === 'give_up') {
        outcome = 'gave_up';
        reason = action.reason;
        break;
      }
      if (remaining <= 0) {
        outcome = 'out_of_patience';
        reason = 'gave up: out of patience';
        break;
      }
      if (usage.costUsd >= cfg.maxCostUsd) {
        outcome = 'cost_cap';
        reason = `reached the cost cap of $${cfg.maxCostUsd.toFixed(2)}`;
        break;
      }
    }
  } catch (err) {
    outcome = 'error';
    reason = err instanceof Error ? err.message : String(err);
    const errUsage = (err as { usage?: Usage }).usage;
    if (errUsage) usage = addUsage(usage, errUsage);
    log(`run error: ${reason}`);
  } finally {
    await deps.finish?.(path.join(cfg.run.dir, 'trace.zip')).catch(() => {});
  }

  const end: EndEvent = {
    kind: 'end',
    at: now().toISOString(),
    outcome,
    reason,
    steps,
    totalUsage: usage,
    personaSeconds,
  };
  await appendEvent(cfg.run.dir, end);
  return {
    persona: p.name,
    outcome,
    reason,
    steps,
    usage,
    personaSeconds,
    runId: cfg.run.id,
    runDir: cfg.run.dir,
  };
}

function describe(a: Action): string {
  switch (a.type) {
    case 'click':
      return `click (${Math.round(a.x)}, ${Math.round(a.y)}) "${a.target}"`;
    case 'type':
      return `type "${a.text}"${a.submit ? ' + Enter' : ''}`;
    case 'scroll':
      return `scroll ${a.direction} ${a.amount}`;
    case 'wait':
      return `wait ${a.seconds}s`;
    case 'read_closely':
      return `read_closely ${a.region.x},${a.region.y} ${a.region.width}x${a.region.height}`;
    case 'give_up':
      return `give_up: ${a.reason}`;
    case 'done':
      return `done: ${a.summary}`;
    case 'back':
      return 'back';
  }
}
