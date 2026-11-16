import { rm } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { reportFromDisk } from './build.js';
import { reportMarkdown, reportPrintHtml } from './export.js';
import { readSession } from '../types/index.js';
import { sessionFromRecordings } from '../../test/support/sessionFromRecordings.js';

it('exports Markdown and print HTML that keep findings simulated and cite steps', async () => {
  const { dir } = await sessionFromRecordings([
    ['dead-button-rush', 2],
    ['clean-rush', 1],
  ]);
  try {
    const report = await reportFromDisk(dir);
    const session = await readSession(dir);
    const md = reportMarkdown(report, session);
    expect(md).toMatch(/^# Standin report: /);
    expect(md).toContain('Simulated.');
    expect(md).toContain('| rush | 1 of 3 |');
    expect(md).toMatch(/### 1\. \[Blocker\] /);
    expect(md).toMatch(/\*\*See:\*\* run dead-button-rush-1, step \d+/);
    expect(md).not.toMatch(/real users will/i);

    const html = await reportPrintHtml(dir, report, session);
    expect(html).toContain('<h1>zoo task</h1>');
    expect(html).toContain('class="pill blocker"');
    expect(html).not.toMatch(/<script/i);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
