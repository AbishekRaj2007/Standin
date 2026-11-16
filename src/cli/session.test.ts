import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { runSession, type RunExecutor } from './session.js';
import { readSession, createRunDir } from '../types/index.js';
import { samplePersona } from '../../test/support/samples.js';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'standin-session-'));
});
afterEach(async () => rm(root, { recursive: true, force: true }));

it('6.1 runs each persona N times sequentially into one session directory', async () => {
  const calls: string[] = [];
  let active = 0;
  const execute: RunExecutor = async ({ persona, n, seed, root: dir }) => {
    active++;
    expect(active).toBe(1); // never parallel
    calls.push(`${persona.name}-${n}`);
    const run = await createRunDir({ root: dir, persona: persona.name, n });
    await new Promise((r) => setTimeout(r, 2));
    active--;
    return {
      outcome: n === 2 ? 'gave_up' : 'done',
      reason: 'x',
      steps: 3,
      usage: {
        inputTokens: 1,
        outputTokens: 1,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        costUsd: 0.1,
      },
      personaSeconds: 9,
      runId: run.id,
      runDir: run.dir,
      seed,
    } as never;
  };
  const { dir, session } = await runSession(
    {
      url: 'http://localhost:4100',
      task: 'Sign up',
      model: 'fake',
      effort: 'medium',
      personas: [samplePersona({ name: 'rush' }), samplePersona({ name: 'asha' })],
      runs: 3,
      seed: 5,
      outDir: root,
      now: new Date(Date.UTC(2026, 10, 16)),
    },
    execute,
  );
  expect(calls).toEqual(['rush-1', 'rush-2', 'rush-3', 'asha-1', 'asha-2', 'asha-3']);
  expect(path.basename(dir)).toBe('20261116-000000-session');
  const saved = await readSession(dir);
  expect(saved).toEqual(session);
  expect(saved.runs).toHaveLength(6);
  expect(saved.runs[0]!.dir).toMatch(/^\d{8}-\d{6}-rush-1$/);
  expect(new Set(saved.runs.map((r) => r.seed)).size).toBe(6);
  expect(saved.totalUsage.costUsd).toBeCloseTo(0.6);
});
