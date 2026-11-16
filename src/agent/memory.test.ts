import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRunDir, StepOutput, type RunDir } from '../types/index.js';
import { FakeStepModel } from './fakeModel.js';
import { runOnce, type RunConfig } from './run.js';
import { capNotes } from './notes.js';
import { samplePersona, sampleStepOutput } from '../../test/support/samples.js';
import { FakeBrowser } from '../../test/support/fakeBrowser.js';

let root: string;
let run: RunDir;
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'standin-mem-'));
  run = await createRunDir({ root, persona: 'rush', n: 1 });
});
afterEach(async () => rm(root, { recursive: true, force: true }));

const cfg = (): RunConfig => ({
  url: 'http://localhost:4100/',
  task: 'Sign up',
  persona: samplePersona({ notesCap: 20 }),
  traits: { patienceSeconds: 100, readingWpm: 300 },
  seed: 1,
  maxSteps: 3,
  maxCostUsd: 1,
  effort: 'medium',
  run,
  platform: { os: 'linux', arch: 'x64', chip: null, node: 'v22' },
  cpuSlowdown: null,
});

describe('4.6 capped notes', () => {
  it('truncates to the cap', () => {
    expect(capNotes('  abcdef  ', 3)).toBe('abc');
    expect(capNotes('ab', 3)).toBe('ab');
  });

  it('notes replace earlier notes, and no earlier screenshot is ever sent', async () => {
    const model = new FakeStepModel([
      sampleStepOutput({ notes: 'FIRST note that is much longer than twenty characters' }),
      sampleStepOutput({ notes: 'SECOND' }),
      sampleStepOutput({ action: { type: 'done', summary: 'ok' } }),
    ]);
    let n = 0;
    const browser = new FakeBrowser();
    const observe = browser.observe.bind(browser);
    browser.observe = async () => ({ ...(await observe()), png: Buffer.from(`shot-${++n}`) });
    await runOnce(cfg(), { model, browser });

    expect(model.requests[1]!.text).toContain('FIRST note that is m');
    expect(model.requests[1]!.text).not.toContain('much longer');
    expect(model.requests[2]!.text).toContain('SECOND');
    expect(model.requests[2]!.text).not.toContain('FIRST');
    model.requests.forEach((r, i) => {
      expect(r.images.map((im) => im.png.toString())).toEqual([`shot-${i + 1}`]);
    });
  });
});

describe('4.7 expectation check', () => {
  it('each step gets the previous expectation and the change report', async () => {
    const model = new FakeStepModel([
      sampleStepOutput({ expectation: 'a sign-up form opens' }),
      sampleStepOutput({ expectation_met: 'no', expectation: 'the button works this time' }),
      sampleStepOutput({ action: { type: 'done', summary: 'ok' } }),
    ]);
    await runOnce(cfg(), { model, browser: new FakeBrowser({ changes: ['none', 'navigation'] }) });
    expect(model.requests[0]!.text).toContain('(nothing yet)');
    expect(model.requests[1]!.text).toContain('You expected: a sign-up form opens');
    expect(model.requests[1]!.text).toContain('nothing on the screen seemed to change');
    expect(model.requests[2]!.text).toContain('You expected: the button works this time');
    expect(model.requests[2]!.text).toContain('a new page loaded');
  });

  it('expectation_met is required in the output', () => {
    const { expectation_met: _e, ...rest } = sampleStepOutput();
    expect(StepOutput.safeParse(rest).success).toBe(false);
  });
});
