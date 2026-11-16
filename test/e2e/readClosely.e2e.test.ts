import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright';
import { startZoo } from '../../fixtures/zoo/server.js';
import { openSession } from '../../src/browser/open.js';
import { runOnce } from '../../src/agent/run.js';
import { FakeStepModel } from '../../src/agent/fakeModel.js';
import { chargeSeconds, TIME } from '../../src/persona/time.js';
import { downscaledSight } from '../../src/persona/sight.js';
import { loadPersona } from '../../src/persona/load.js';
import { createRunDir, readEvents } from '../../src/types/index.js';
import { sampleStepOutput } from '../support/samples.js';

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => browser?.close());

it('4.5 read_closely returns a full-resolution crop next step and charges reading time', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'standin-read-'));
  const zoo = await startZoo({ port: 0, defects: ['below-fold-submit'] });
  const asha = loadPersona('asha'); // scale 0.6, 160 wpm
  const o = await openSession({ device: asha.device, browser, tracing: false });
  try {
    const run = await createRunDir({ root, persona: 'asha', n: 1 });
    const region = { x: 300, y: 250, width: 200, height: 150 }; // in 0.6-scale screenshot space
    const model = new FakeStepModel([
      sampleStepOutput({ action: { type: 'read_closely', region } }),
      sampleStepOutput({ action: { type: 'done', summary: 'read it' } }),
    ]);
    const traits = { patienceSeconds: 1000, readingWpm: asha.readingWpm };
    await runOnce(
      {
        url: zoo.url + '/signup',
        task: 'Read the page',
        persona: asha,
        traits,
        seed: 1,
        maxSteps: 3,
        maxCostUsd: 1,
        effort: 'medium',
        run,
        platform: { os: process.platform, arch: process.arch, chip: null, node: process.version },
        cpuSlowdown: null,
      },
      { model, browser: o.session, charge: chargeSeconds, sight: downscaledSight },
    );

    // First request: one downscaled image. Second: the crop, then the screen.
    expect(model.requests[0]!.images).toHaveLength(1);
    const second = model.requests[1]!;
    expect(second.images).toHaveLength(2);
    const crop = await sharp(second.images[0]!.png).metadata();
    expect(crop.width).toBe(Math.round(region.width / asha.screenshotScale));
    expect(crop.height).toBe(Math.round(region.height / asha.screenshotScale));
    const screen = await sharp(second.images[1]!.png).metadata();
    expect(screen.width).toBe(Math.round(1280 * asha.screenshotScale));
    expect(second.text).toMatch(/close-up/);

    const events = await readEvents(run.dir);
    const step1 = events.find((e) => e.kind === 'step' && e.step === 1);
    if (step1?.kind !== 'step') throw new Error('no step 1');
    const words = step1.measurements.regionWordCount!;
    expect(words).toBeGreaterThan(5);
    expect(step1.personaSeconds).toBeCloseTo(TIME.readBase + (words / asha.readingWpm) * 60);
    // The word count is a harness measurement: it never reaches the prompt.
    expect(second.text).not.toContain(String(words));
    expect((await stat(path.join(run.dir, step1.closeReadShot!))).isFile()).toBe(true);
  } finally {
    await o.close();
    await zoo.close();
    await rm(root, { recursive: true, force: true });
  }
});
