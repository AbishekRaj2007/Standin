import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { runOnce } from '../agent/run.js';
import { FakeStepModel } from '../agent/fakeModel.js';
import { createRunDir } from '../types/index.js';
import { chargeSeconds } from './time.js';
import { samplePersona, sampleStepOutput } from '../../test/support/samples.js';
import { FakeBrowser } from '../../test/support/fakeBrowser.js';

it('a slow API response costs the persona nothing', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'standin-time-'));
  try {
    const results = [];
    for (const modelMs of [5, 120_000]) {
      const run = await createRunDir({ root, persona: 'rush', n: modelMs });
      const r = await runOnce(
        {
          url: 'http://localhost:4100/',
          task: 'x',
          persona: samplePersona(),
          traits: { patienceSeconds: 1000, readingWpm: 300 },
          seed: 1,
          maxSteps: 3,
          maxCostUsd: 10,
          effort: 'medium',
          run,
          platform: { os: 'linux', arch: 'x64', chip: null, node: 'v22' },
          cpuSlowdown: null,
        },
        {
          model: new FakeStepModel([sampleStepOutput()], { modelMs }),
          browser: new FakeBrowser({ elapsedMs: 700 }),
          charge: chargeSeconds,
        },
      );
      results.push(r.personaSeconds);
    }
    expect(results[0]).toBeGreaterThan(0);
    expect(results[1]).toBe(results[0]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
