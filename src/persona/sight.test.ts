import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { downscaledSight } from './sight.js';
import { runOnce } from '../agent/run.js';
import { FakeStepModel } from '../agent/fakeModel.js';
import { createRunDir } from '../types/index.js';
import { samplePersona, sampleStepOutput } from '../../test/support/samples.js';
import { FakeBrowser } from '../../test/support/fakeBrowser.js';

async function blank(width: number, height: number) {
  return sharp({ create: { width, height, channels: 3, background: '#fff' } })
    .png()
    .toBuffer();
}

describe('downscaled sight', () => {
  it('shrinks by the persona scale', async () => {
    const r = await downscaledSight.shrink(await blank(1280, 800), 0.4);
    expect([r.width, r.height]).toEqual([512, 320]);
    const meta = await sharp(r.png).metadata();
    expect([meta.width, meta.height]).toEqual([512, 320]);
  });

  it('sends the small image and saves the full one', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'standin-sight-'));
    try {
      const run = await createRunDir({ root, persona: 'rush', n: 1 });
      const model = new FakeStepModel([
        sampleStepOutput({ action: { type: 'done', summary: 'ok' } }),
      ]);
      await runOnce(
        {
          url: 'http://localhost:4100/',
          task: 'x',
          persona: samplePersona({ screenshotScale: 0.5 }),
          traits: { patienceSeconds: 100, readingWpm: 300 },
          seed: 1,
          maxSteps: 2,
          maxCostUsd: 1,
          effort: 'medium',
          run,
          platform: { os: 'linux', arch: 'x64', chip: null, node: 'v22' },
          cpuSlowdown: null,
        },
        {
          model,
          browser: new FakeBrowser({ png: await blank(1280, 800) }),
          sight: downscaledSight,
        },
      );
      const sent = await sharp(model.requests[0]!.images[0]!.png).metadata();
      expect([sent.width, sent.height]).toEqual([640, 400]);
      const saved = await sharp(await readFile(path.join(run.shotsDir, '0001.png'))).metadata();
      expect([saved.width, saved.height]).toEqual([1280, 800]);
      expect(model.requests[0]!.system).toContain('640 by 400 pixels');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
