/**
 * Builds a demo session with real screenshots from the scripted scenarios, then
 * writes report.json and report.html. No model is called; use it to look at the
 * viewer (PLAN.md Phase 7) without spending money.
 *
 *   pnpm tsx scripts/demo-session.ts [--bundle] [--out runs]
 */
import { chromium } from 'playwright';
import { startZoo } from '../fixtures/zoo/server.js';
import { runOnce } from '../src/agent/run.js';
import { openSession } from '../src/browser/open.js';
import { runSession } from '../src/cli/session.js';
import { reportCommand } from '../src/cli/reportCommand.js';
import { consoleIo } from '../src/cli/confirm.js';
import { downscaledSight } from '../src/persona/sight.js';
import { chargeSeconds } from '../src/persona/time.js';
import { loadPersona } from '../src/persona/load.js';
import { varyTraits } from '../src/persona/traits.js';
import { createRunDir } from '../src/types/index.js';
import { buildViewer } from '../src/viewer/build.js';
import { SCENARIOS, ScriptModel } from './scenarios.js';

const args = process.argv.slice(2);
const bundle = args.includes('--bundle');
const outDir = args.includes('--out') ? args[args.indexOf('--out') + 1]! : 'runs';
const PICK = ['dead-button-rush', 'jargon-label-asha', 'tiny-tap-target-signal', 'clean-rush'];

const browser = await chromium.launch();
try {
  const personas = [...new Set(PICK.map((n) => SCENARIOS[n]!.persona))].map((p) => loadPersona(p));
  let i = 0;
  const { dir } = await runSession(
    {
      url: 'http://localhost:4100 (zoo, scripted)',
      task: 'Scripted demo of the zoo defects',
      model: 'scripted',
      effort: 'medium',
      personas: personas.slice(0, 1),
      runs: PICK.length,
      seed: 1,
      outDir,
    },
    async ({ root, seed }) => {
      const name = PICK[i++]!;
      const s = SCENARIOS[name]!;
      const persona = loadPersona(s.persona);
      const zoo = await startZoo({ port: 0, defects: s.defects });
      const o = await openSession({ device: persona.device, browser });
      try {
        const run = await createRunDir({ root, persona: persona.name, n: i });
        return await runOnce(
          {
            url: zoo.url,
            task: s.task,
            persona,
            traits: { ...varyTraits(persona, seed), patienceSeconds: 10_000 },
            seed,
            maxSteps: s.steps.length + 1,
            maxCostUsd: 1,
            effort: 'medium',
            run,
            platform: {
              os: process.platform,
              arch: process.arch,
              chip: null,
              node: process.version,
            },
            cpuSlowdown: null,
          },
          {
            model: new ScriptModel(o.page, persona.screenshotScale, s.steps),
            browser: o.session,
            charge: chargeSeconds,
            sight: downscaledSight,
            finish: (trace) => o.close(trace),
          },
        );
      } finally {
        await o.close();
        await zoo.close();
      }
    },
  );
  await reportCommand(
    dir,
    { buildViewer: (d, report) => buildViewer(d, report, { bundle }) },
    consoleIo,
  );
} finally {
  await browser.close();
}
