import type { Browser } from 'playwright';
import type { StepModel } from '../agent/claude.js';
import { runOnce, type RunResult } from '../agent/run.js';
import { calibrateCpu } from '../browser/calibrate.js';
import { openSession } from '../browser/open.js';
import { cdpFor, setCpuRate, setNetwork } from '../browser/throttle.js';
import { detectChip, type SystemFacts } from '../doctor/facts.js';
import { downscaledSight } from '../persona/sight.js';
import { chargeSeconds } from '../persona/time.js';
import { varyTraits } from '../persona/traits.js';
import { createRunDir, type Effort, type Persona } from '../types/index.js';

export interface ExecuteRunOptions {
  url: string;
  task: string;
  persona: Persona;
  /** Per-run seed; traits are derived from it. */
  seed: number;
  n: number;
  root: string;
  model: StepModel;
  effort: Effort;
  maxSteps: number;
  maxCostUsd: number;
  allowedOrigins: string[];
  headless: boolean;
  facts: SystemFacts;
  browser?: Browser;
  storageState?: string;
  slowResponseMs?: number;
  log: (line: string) => void;
  signal?: AbortSignal;
}

/**
 * One persona run with every enforced limit in place: device profile, calibrated
 * CPU throttle, network throttle, downscaled sight, time costs and patience.
 */
export async function executeRun(o: ExecuteRunOptions): Promise<RunResult> {
  const p = o.persona;
  const traits = varyTraits(p, o.seed);
  const opened = await openSession({
    device: p.device,
    allowedOrigins: o.allowedOrigins,
    target: o.url,
    headless: o.headless,
    ...(o.browser ? { browser: o.browser } : {}),
    ...(o.storageState ? { storageState: o.storageState } : {}),
    ...(o.slowResponseMs ? { slowResponseMs: o.slowResponseMs } : {}),
  });
  try {
    let cpuSlowdown: number | null = null;
    if (p.throttle.cpuBenchTargetMs || p.throttle.network) {
      const cdp = await cdpFor(opened.page);
      if (p.throttle.cpuBenchTargetMs) {
        const cal = await calibrateCpu(opened.page, cdp, p.throttle.cpuBenchTargetMs);
        cpuSlowdown = cal.factor;
        o.log(
          `calibrated CPU slowdown ${cal.factor}x (benchmark ${cal.baseMs.toFixed(0)} ms -> ` +
            `${cal.achievedMs.toFixed(0)} ms, target ${cal.targetMs} ms)`,
        );
        await setCpuRate(cdp, cal.factor);
      }
      await setNetwork(cdp, p.throttle.network);
    }
    const run = await createRunDir({ root: o.root, persona: p.name, n: o.n });
    return await runOnce(
      {
        url: o.url,
        task: o.task,
        persona: p,
        traits,
        seed: o.seed,
        maxSteps: o.maxSteps,
        maxCostUsd: o.maxCostUsd,
        effort: o.effort,
        run,
        platform: {
          os: o.facts.platform,
          arch: o.facts.arch,
          chip: detectChip(o.facts),
          node: o.facts.nodeVersion,
        },
        cpuSlowdown,
      },
      {
        model: o.model,
        browser: opened.session,
        charge: chargeSeconds,
        sight: downscaledSight,
        log: o.log,
        ...(o.signal ? { signal: o.signal } : {}),
        finish: (trace) => opened.close(trace),
      },
    );
  } finally {
    await opened.close();
  }
}
