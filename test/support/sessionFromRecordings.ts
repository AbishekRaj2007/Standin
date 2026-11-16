import { cp, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { RECORDINGS_DIR } from './recordings.js';
import { readEvents, writeSession, ZERO, type Session } from './sessionTypes.js';

/**
 * Builds a session directory on disk from recordings, each copied as its own run:
 * [recordingName, copies] pairs.
 */
export async function sessionFromRecordings(
  spec: [string, number][],
): Promise<{ dir: string; session: Session }> {
  const dir = await mkdtemp(path.join(tmpdir(), 'standin-report-'));
  const session: Session = {
    id: 'test-session',
    createdAt: '2026-11-16T00:00:00.000Z',
    url: 'http://localhost:4100',
    task: 'zoo task',
    model: 'scripted',
    effort: 'medium',
    seed: 1,
    personas: [],
    runsPerPersona: 1,
    runs: [],
    totalUsage: ZERO,
  };
  for (const [name, copies] of spec) {
    for (let n = 1; n <= copies; n++) {
      const runDir = `${name}-${n}`;
      await cp(path.join(RECORDINGS_DIR, name), path.join(dir, runDir), { recursive: true });
      const events = await readEvents(path.join(dir, runDir));
      const start = events[0]!;
      const end = events.at(-1)!;
      if (start.kind !== 'start' || end.kind !== 'end') throw new Error('bad recording');
      if (!session.personas.includes(start.persona.name)) session.personas.push(start.persona.name);
      session.runs.push({
        runId: runDir,
        dir: runDir,
        persona: start.persona.name,
        n,
        seed: n,
        outcome: end.outcome,
        reason: end.reason,
        steps: end.steps,
        personaSeconds: end.personaSeconds,
        usage: end.totalUsage,
      });
    }
  }
  await writeSession(dir, session);
  return { dir, session };
}
