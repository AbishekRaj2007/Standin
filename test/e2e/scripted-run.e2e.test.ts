import { mkdtemp, rm, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright';
import { startZoo } from '../../fixtures/zoo/server.js';
import { openSession } from '../../src/browser/open.js';
import {
  appendEvent,
  createRunDir,
  readEvents,
  shotName,
  type Action,
  type Measurements,
} from '../../src/types/index.js';
import { desktop } from '../support/devices.js';
import { sampleStart, sampleStepOutput, zeroUsage } from '../support/samples.js';

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => browser?.close());

/** Checkpoint 2: a non-AI run through observe and act writes a valid events.jsonl. */
it('scripted run drives the zoo end to end and records events', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'standin-scripted-'));
  const zoo = await startZoo({ port: 0 });
  const o = await openSession({ device: desktop, browser, tracing: true });
  try {
    const run = await createRunDir({ root, persona: 'script', n: 1 });
    await appendEvent(run.dir, { ...sampleStart(), runId: run.id, url: zoo.url });
    await o.session.goto(zoo.url);

    const at = async (sel: string) => {
      const b = (await o.page.locator(sel).boundingBox())!;
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    const script: (() => Promise<Action>)[] = [
      async () => ({ type: 'click', ...(await at('#signup-link')), target: 'Sign up' }),
      async () => ({ type: 'click', ...(await at('#name')), target: 'name' }),
      async () => ({ type: 'type', text: 'Al', submit: false }),
      async () => ({ type: 'click', ...(await at('#email')), target: 'email' }),
      async () => ({ type: 'type', text: 'al@example.com', submit: false }),
      async () => ({ type: 'click', ...(await at('#password')), target: 'password' }),
      async () => ({ type: 'type', text: 'password1', submit: true }),
      async () => ({ type: 'click', ...(await at('#create-project')), target: 'Create project' }),
      async () => ({ type: 'click', ...(await at('#pname')), target: 'name' }),
      async () => ({ type: 'type', text: 'Apollo', submit: false }),
      async () => ({ type: 'click', ...(await at('#pdesc')), target: 'description' }),
      async () => ({ type: 'type', text: 'Moon', submit: false }),
      async () => ({ type: 'click', ...(await at('#project-submit')), target: 'Create project' }),
      async () => ({ type: 'click', ...(await at('#invite-link')), target: 'Invite' }),
      async () => ({ type: 'click', ...(await at('#iemail')), target: 'email' }),
      async () => ({ type: 'type', text: 'teammate@example.com', submit: true }),
      async () => ({ type: 'done', summary: 'invited' }),
    ];

    for (let i = 0; i < script.length; i++) {
      const step = i + 1;
      const obs = await o.session.observe();
      await writeFile(path.join(run.shotsDir, shotName(step)), obs.png);
      const action = await script[i]!();
      const r = await o.session.act(action, 1);
      const m: Measurements = {
        url: obs.url,
        title: obs.title,
        viewport: obs.viewport,
        isMobile: false,
        sinceSettledMs: obs.sinceSettledMs,
        consoleErrors: [...obs.consoleErrors, ...r.consoleErrors],
        failedRequests: [...obs.failedRequests, ...r.failedRequests],
        slowResponses: [...obs.slowResponses, ...r.slowResponses],
        blockedRequests: [...obs.blockedRequests, ...r.blockedRequests],
        visibleErrorTexts: r.visibleErrorTexts,
        element: r.element,
        formSubmit: r.formSubmit,
        sameFormAfter: r.sameFormAfter,
        change: r.change,
        regionWordCount: null,
        loadMs: r.change?.navigated ? r.change.settleMs : null,
      };
      await appendEvent(run.dir, {
        kind: 'step',
        step,
        at: new Date().toISOString(),
        screenshot: `shots/${shotName(step)}`,
        screenshotScale: 1,
        closeReadShot: null,
        output: sampleStepOutput({ action }),
        measurements: m,
        usage: zeroUsage,
        modelMs: 0,
        retries: 0,
        personaSeconds: 0,
        patienceRemaining: 100,
        patienceLevel: 'fine',
      });
    }
    await o.close(path.join(run.dir, 'trace.zip'));

    const events = await readEvents(run.dir);
    expect(events).toHaveLength(script.length + 1);
    const last = events.at(-2);
    expect(last?.kind === 'step' && last.measurements.change?.urlAfter).toMatch(/invited=/);
    expect((await readdir(run.shotsDir)).length).toBe(script.length);
    expect(await readdir(run.dir)).toContain('trace.zip');
  } finally {
    await o.close();
    await zoo.close();
    await rm(root, { recursive: true, force: true });
  }
});
