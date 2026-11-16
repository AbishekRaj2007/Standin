import { rm } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { formatSummary } from './summary.js';
import { reportFromDisk } from './build.js';
import { sessionFromRecordings } from '../../test/support/sessionFromRecordings.js';

it('6.6 terminal summary', async () => {
  const { dir } = await sessionFromRecordings([
    ['dead-button-rush', 2],
    ['clean-rush', 1],
    ['jargon-label-asha', 1],
    ['tiny-tap-target-signal', 1],
  ]);
  try {
    const report = await reportFromDisk(dir);
    expect(formatSummary(report, 'runs/x/report.html')).toMatchSnapshot();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
