import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { startZoo } from '../../fixtures/zoo/server.js';
import { runReset, withReset, ResetError } from '../../src/cli/reset.js';
import { runSession, type RunExecutor } from '../../src/cli/session.js';
import { createRunDir } from '../../src/types/index.js';
import { samplePersona } from '../support/samples.js';
import { zeroUsage } from '../support/samples.js';

async function signUp(base: string) {
  const r = await fetch(base + '/signup', {
    method: 'POST',
    body: new URLSearchParams({ name: 'Sam', email: 'sam@example.com', password: 'password1' }),
    redirect: 'manual',
  });
  return r.status === 303 ? 'created' : 'rejected';
}

describe('9.4 starting state', () => {
  it('the reset command runs before every run, so each run starts from the same data', async () => {
    const zoo = await startZoo({ port: 0 });
    const root = await mkdtemp(path.join(tmpdir(), 'standin-reset-'));
    try {
      const resetCmd = `node -e "fetch('${zoo.url}/__zoo/reset',{method:'POST'}).then(r=>process.exit(r.ok?0:1))"`;
      const seen: string[] = [];
      const execute: RunExecutor = async ({ persona, n, root: dir }) => {
        // Every run signs up with the same email; without a reset the second would be rejected.
        seen.push(await signUp(zoo.url));
        const run = await createRunDir({ root: dir, persona: persona.name, n });
        return {
          outcome: 'done',
          reason: 'ok',
          steps: 1,
          usage: zeroUsage,
          personaSeconds: 1,
          runId: run.id,
          runDir: run.dir,
        };
      };
      const plan = {
        url: zoo.url,
        task: 'Sign up',
        model: 'fake',
        effort: 'medium',
        personas: [samplePersona()],
        runs: 3,
        seed: 1,
        outDir: root,
      };
      await runSession(plan, withReset(resetCmd, execute));
      expect(seen).toEqual(['created', 'created', 'created']);

      seen.length = 0;
      await runSession(plan, execute);
      expect(seen).toEqual(['rejected', 'rejected', 'rejected']); // data left from before
    } finally {
      await zoo.close();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('a failing reset command stops with its error', async () => {
    await expect(runReset('node -e "process.exit(3)"')).rejects.toThrow(ResetError);
    await expect(runReset('node -e "process.exit(3)"')).rejects.toThrow(/exit 3/);
  });
});
