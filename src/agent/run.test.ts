import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRunDir, readEvents, type RunDir } from '../types/index.js';
import { FakeStepModel } from './fakeModel.js';
import { runOnce, type RunConfig } from './run.js';
import { ModelRefusalError, ZERO_USAGE } from './claude.js';
import { patienceLevel } from './run.js';
import { chargeSeconds } from '../persona/time.js';
import { samplePersona, sampleStepOutput } from '../../test/support/samples.js';
import { FakeBrowser } from '../../test/support/fakeBrowser.js';

let root: string;
let run: RunDir;
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'standin-run-'));
  run = await createRunDir({ root, persona: 'rush', n: 1 });
});
afterEach(async () => rm(root, { recursive: true, force: true }));

function cfg(over: Partial<RunConfig> = {}): RunConfig {
  return {
    url: 'http://localhost:4100/',
    task: 'Sign up',
    persona: samplePersona(),
    traits: { patienceSeconds: 120, readingWpm: 400 },
    seed: 7,
    maxSteps: 40,
    maxCostUsd: 2,
    effort: 'medium',
    run,
    platform: { os: 'darwin', arch: 'arm64', chip: 'Apple Silicon', node: 'v22.0.0' },
    cpuSlowdown: null,
    ...over,
  };
}

const click = sampleStepOutput();
const done = sampleStepOutput({ action: { type: 'done', summary: 'signed up' } });
const giveUp = sampleStepOutput({ action: { type: 'give_up', reason: 'lost' } });

describe('runOnce', () => {
  it('observes, decides, acts and records until done', async () => {
    const model = new FakeStepModel([click, click, done]);
    const browser = new FakeBrowser();
    let traced = '';
    const r = await runOnce(cfg(), {
      model,
      browser,
      finish: async (p) => {
        traced = p;
      },
    });
    expect(r.outcome).toBe('done');
    expect(r.steps).toBe(3);
    expect(browser.gotoUrl).toBe('http://localhost:4100/');
    expect(browser.actions).toHaveLength(2); // done is not acted on
    const events = await readEvents(run.dir);
    expect(events.map((e) => e.kind)).toEqual(['start', 'step', 'step', 'step', 'end']);
    expect(await readdir(run.shotsDir)).toEqual(['0001.png', '0002.png', '0003.png']);
    expect(traced).toBe(path.join(run.dir, 'trace.zip'));
    expect(r.usage.costUsd).toBeCloseTo(0.03);
  });

  it('ends on give_up with the reason', async () => {
    const r = await runOnce(cfg(), {
      model: new FakeStepModel([giveUp]),
      browser: new FakeBrowser(),
    });
    expect(r.outcome).toBe('gave_up');
    expect(r.reason).toBe('lost');
  });

  it('ends at the step cap', async () => {
    const r = await runOnce(cfg({ maxSteps: 4 }), {
      model: new FakeStepModel([click]),
      browser: new FakeBrowser(),
    });
    expect(r.outcome).toBe('step_cap');
    expect(r.steps).toBe(4);
  });

  it('ends at the cost cap', async () => {
    const r = await runOnce(cfg({ maxCostUsd: 0.25 }), {
      model: new FakeStepModel([click], { costPerCall: 0.1 }),
      browser: new FakeBrowser(),
    });
    expect(r.outcome).toBe('cost_cap');
    expect(r.steps).toBe(3);
  });

  it('records a model error as the run outcome', async () => {
    const r = await runOnce(cfg(), {
      model: new FakeStepModel([new ModelRefusalError('cyber', null, ZERO_USAGE)]),
      browser: new FakeBrowser(),
    });
    expect(r.outcome).toBe('error');
    const events = await readEvents(run.dir);
    expect(events.at(-1)?.kind).toBe('end');
  });

  it('sends one request per step with the system prompt unchanged', async () => {
    const model = new FakeStepModel([click, click, done]);
    await runOnce(cfg(), { model, browser: new FakeBrowser() });
    expect(model.requests).toHaveLength(3);
    expect(new Set(model.requests.map((r) => r.system)).size).toBe(1);
    expect(model.requests.every((r) => r.images.length === 1)).toBe(true);
  });

  it('ends as "gave up: out of patience" when the budget is spent', async () => {
    const model = new FakeStepModel([click]);
    const r = await runOnce(cfg({ traits: { patienceSeconds: 6, readingWpm: 400 } }), {
      model,
      browser: new FakeBrowser({ elapsedMs: 600 }),
      charge: chargeSeconds,
    });
    expect(r.outcome).toBe('out_of_patience');
    expect(r.reason).toBe('gave up: out of patience');
    expect(r.steps).toBe(3); // 2.5 s per click
    // The persona was told it was running out before the end.
    expect(model.requests.at(-1)!.text).toMatch(/about to leave|restless/);
    const events = await readEvents(run.dir);
    const last = events.at(-2);
    expect(last?.kind === 'step' && last.patienceLevel).toBe('gone');
  });

  it('maps remaining patience to coarse levels', () => {
    expect(patienceLevel(90, 100)).toBe('fine');
    expect(patienceLevel(40, 100)).toBe('restless');
    expect(patienceLevel(10, 100)).toBe('about_to_leave');
    expect(patienceLevel(0, 100)).toBe('gone');
  });

  it('stops before the next step when asked, and records it', async () => {
    const stop = new AbortController();
    const model = new FakeStepModel([
      click,
      () => {
        stop.abort();
        return click;
      },
      click,
    ]);
    const r = await runOnce(cfg(), { model, browser: new FakeBrowser(), signal: stop.signal });
    expect(r.outcome).toBe('stopped');
    expect(r.steps).toBe(2);
    expect(model.requests).toHaveLength(2);
    expect((await readEvents(run.dir)).at(-1)).toMatchObject({ kind: 'end', outcome: 'stopped' });
  });
});
