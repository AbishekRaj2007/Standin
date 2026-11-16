import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright';
import { startZoo } from '../../fixtures/zoo/server.js';
import { executeRun } from '../../src/cli/execute.js';
import { FakeStepModel } from '../../src/agent/fakeModel.js';
import { loadPersona } from '../../src/persona/load.js';
import { currentFacts } from '../../src/doctor/facts.js';
import { readEvents } from '../../src/types/index.js';
import { sampleStepOutput } from '../support/samples.js';

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => browser?.close());

it('4.9 wiring: each persona runs against the zoo with its limits (fake model)', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'standin-exec-'));
  const zoo = await startZoo({ port: 0 });
  try {
    for (const name of ['rush', 'asha', 'signal']) {
      const persona = loadPersona(name);
      const model = new FakeStepModel([
        sampleStepOutput({ action: { type: 'scroll', direction: 'down', amount: 2 } }),
        sampleStepOutput({ action: { type: 'done', summary: 'ok' } }),
      ]);
      const r = await executeRun({
        url: zoo.url,
        task: 'Sign up',
        persona,
        seed: 11,
        n: 1,
        root,
        model,
        effort: 'medium',
        maxSteps: 5,
        maxCostUsd: 1,
        allowedOrigins: [],
        headless: true,
        facts: currentFacts(),
        browser,
        log: () => {},
      });
      expect(r.outcome).toBe('done');
      const [start] = await readEvents(r.runDir);
      if (start?.kind !== 'start') throw new Error('no start');
      expect(start.persona.name).toBe(name);
      expect(start.seed).toBe(11);
      if (name === 'signal') expect(start.cpuSlowdown).toBeGreaterThanOrEqual(1);
      else expect(start.cpuSlowdown).toBeNull();
      expect(model.requests[0]!.system).toContain(
        `${Math.round(persona.device.viewport.width * persona.screenshotScale)} by`,
      );
    }
  } finally {
    await zoo.close();
    await rm(root, { recursive: true, force: true });
  }
});
