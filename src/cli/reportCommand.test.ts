import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { expect, it } from 'vitest';
import { reportCommand } from './reportCommand.js';
import { readReport, REPORT_FILE, withoutWriteUps } from '../report/index.js';
import { FakeStepModel } from '../agent/fakeModel.js';
import type { Io } from './confirm.js';
import { sessionFromRecordings } from '../../test/support/sessionFromRecordings.js';

const io: Io = { out: () => {}, err: () => {}, confirm: async () => false };

it('6.7 a rebuilt report.json is identical apart from the write-ups', async () => {
  const { dir } = await sessionFromRecordings([
    ['dead-button-rush', 2],
    ['slow-endpoint-signal', 1],
    ['clean-rush', 1],
  ]);
  try {
    const first = await reportCommand(dir, {}, io);
    const f = first.findings[0]!;
    const withWriteUp = await reportCommand(
      dir,
      {
        writeUpModel: new FakeStepModel([
          {
            items: [
              {
                id: f.id,
                title: 'Dead button',
                description: 'In simulated runs nothing happened.',
                suggestedFix: 'Fix it.',
                citedStep: { runId: f.occurrences[0]!.runId, step: f.occurrences[0]!.step },
              },
            ],
          },
        ]),
      },
      io,
    );
    expect(withWriteUp.findings[0]!.writeUp?.title).toBe('Dead button');
    const before = await readFile(path.join(dir, REPORT_FILE), 'utf8');

    // Rebuild from events only: the same report, and earlier write-ups are kept.
    const rebuilt = await reportCommand(dir, {}, io);
    expect(withoutWriteUps(rebuilt)).toEqual(withoutWriteUps(withWriteUp));
    expect(await readFile(path.join(dir, REPORT_FILE), 'utf8')).toBe(before);
    expect(withoutWriteUps(await readReport(dir))).toEqual(first);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
