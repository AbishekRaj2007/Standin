/**
 * Writes scripted recordings to test/recordings/ for detector tests (PLAN.md 5.x).
 *
 * Each scenario drives the real zoo in a real browser through runOnce, so every
 * harness measurement (changes, element sizes, errors, timings) is genuine. The
 * persona's side (thoughts, expectation_met, unknown_terms, give_up) is scripted
 * to what a persona plausibly says at that step. No model is called.
 *
 * These stand in until Phase 4 runs with Claude produce real recordings (PLAN.md
 * 5.1 asks for those); they are labelled "scripted" in test/recordings/README.md.
 *
 *   pnpm tsx scripts/record-fixtures.ts [scenario...]
 */
import { mkdir, readdir, rename } from 'node:fs/promises';
import { rm as remove } from 'node:fs/promises';
import path from 'node:path';
import { chromium, type Browser } from 'playwright';
import { startZoo } from '../fixtures/zoo/server.js';
import { runOnce } from '../src/agent/run.js';
import { openSession } from '../src/browser/open.js';
import { downscaledSight } from '../src/persona/sight.js';
import { chargeSeconds } from '../src/persona/time.js';
import { loadPersona } from '../src/persona/load.js';
import { varyTraits } from '../src/persona/traits.js';
import { createRunDir } from '../src/types/index.js';
import { SCENARIOS, ScriptModel, type Scenario } from './scenarios.js';

async function record(browser: Browser, name: string, s: Scenario, dest: string) {
  const persona = loadPersona(s.persona);
  const zoo = await startZoo({ port: 0, defects: s.defects });
  const o = await openSession({ device: persona.device, browser, tracing: false });
  const tmp = path.join(dest, `.tmp-${name}`);
  await remove(tmp, { recursive: true, force: true });
  await mkdir(tmp, { recursive: true });
  try {
    const run = await createRunDir({
      root: tmp,
      persona: persona.name,
      n: 1,
      now: new Date(Date.UTC(2026, 10, 16)),
    });
    const r = await runOnce(
      {
        url: zoo.url,
        task: s.task,
        persona,
        traits: { ...varyTraits(persona, 1), patienceSeconds: 10_000 },
        seed: 1,
        maxSteps: s.steps.length + 1,
        maxCostUsd: 1,
        effort: 'medium',
        run,
        platform: { os: 'scripted', arch: 'scripted', chip: null, node: process.version },
        cpuSlowdown: null,
      },
      {
        model: new ScriptModel(o.page, persona.screenshotScale, s.steps),
        browser: o.session,
        charge: chargeSeconds,
        sight: downscaledSight,
      },
    );
    const final = path.join(dest, name);
    await remove(final, { recursive: true, force: true });
    await mkdir(final, { recursive: true });
    await rename(path.join(run.dir, 'events.jsonl'), path.join(final, 'events.jsonl'));
    console.log(`${name}: ${r.outcome} after ${r.steps} steps`);
  } finally {
    await o.close();
    await zoo.close();
    await remove(tmp, { recursive: true, force: true });
  }
}

const dest = path.resolve('test/recordings');
const wanted = process.argv.slice(2);
const browser = await chromium.launch();
try {
  for (const [name, s] of Object.entries(SCENARIOS)) {
    if (wanted.length && !wanted.includes(name)) continue;
    await record(browser, name, s, dest);
  }
} finally {
  await browser.close();
}
console.log((await readdir(dest)).filter((f) => !f.startsWith('.')).join('\n'));
