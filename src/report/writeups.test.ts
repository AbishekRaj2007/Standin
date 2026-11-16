import { rm } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { addWriteUps, withoutWriteUps } from './writeups.js';
import { reportFromDisk, Report } from './build.js';
import { FakeStepModel } from '../agent/fakeModel.js';
import { sessionFromRecordings } from '../../test/support/sessionFromRecordings.js';

describe('6.5 write-ups', () => {
  it('applies valid write-ups that cite a step and rejects bad ones', async () => {
    const { dir } = await sessionFromRecordings([['dead-button-rush', 2]]);
    try {
      const report = await reportFromDisk(dir);
      const [a, b, c] = report.findings;
      const occ = (f: typeof a) => ({
        runId: f!.occurrences[0]!.runId,
        step: f!.occurrences[0]!.step,
      });
      const model = new FakeStepModel([
        {
          items: [
            {
              id: a!.id,
              title: 'Create account button does nothing',
              description: 'In simulated runs the button did nothing. Personas left.',
              suggestedFix: 'Make it submit the form.',
              citedStep: occ(a),
            },
            {
              id: b!.id,
              title: 'x',
              description: 'Real users will abandon this. Simulated.',
              suggestedFix: 'x',
              citedStep: occ(b),
            },
            {
              id: c!.id,
              title: 'x',
              description: 'Simulated personas struggled.',
              suggestedFix: 'x',
              citedStep: { runId: 'nope', step: 1 },
            },
          ],
        },
      ]);
      const { report: out, rejected } = await addWriteUps(report, model);
      expect(Report.safeParse(out).success).toBe(true);
      expect(out.findings[0]!.writeUp?.title).toBe('Create account button does nothing');
      expect(out.findings[0]!.writeUp?.citedStep).toEqual(occ(a));
      expect(out.findings[1]!.writeUp).toBeNull();
      expect(out.findings[2]!.writeUp).toBeNull();
      expect(rejected).toBe(2);
      expect(model.requests[0]!.images).toEqual([]);
      expect(model.requests[0]!.text).toContain(a!.id);
      expect(withoutWriteUps(out)).toEqual(report);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
