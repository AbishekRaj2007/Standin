import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildViewer, safeJson, type ViewerData } from './build.js';
import { reportFromDisk } from '../report/build.js';
import { TINY_PNG } from '../../test/support/fakeBrowser.js';
import { sessionFromRecordings } from '../../test/support/sessionFromRecordings.js';
import { writeFile, mkdir } from 'node:fs/promises';

function embedded(html: string): ViewerData {
  const m = /<script type="application\/json" id="standin-data">([\s\S]*?)<\/script>/.exec(html);
  return JSON.parse(m![1]!) as ViewerData;
}

describe('viewer', () => {
  it('7.1 writes a self-contained report.html with report and events embedded', async () => {
    const { dir } = await sessionFromRecordings([
      ['dead-button-rush', 1],
      ['clean-rush', 1],
    ]);
    try {
      const report = await reportFromDisk(dir);
      const file = await buildViewer(dir, report);
      expect(path.basename(file)).toBe('report.html');
      const html = await readFile(file, 'utf8');
      // Opens from disk with no server: no external scripts, styles or fetches.
      expect(html).not.toMatch(/<script[^>]+src=/);
      expect(html).not.toMatch(/<link[^>]+stylesheet/);
      expect(html).not.toMatch(/fetch\(/);
      const data = embedded(html);
      expect(data.report).toEqual(report);
      expect(data.runs).toHaveLength(2);
      expect(data.runs[0]!.steps[0]!.screenshot).toBe('shots/0001.png');
      expect(data.runs[0]!.signals.some((s) => s.type === 'dead_click')).toBe(true);
      expect(data.shots).toBeUndefined();
      expect(html).toContain('Simulated.');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('7.7 --bundle inlines screenshots so the file works after being moved', async () => {
    const { dir } = await sessionFromRecordings([['below-fold-rush', 1]]);
    const elsewhere = await mkdtemp(path.join(tmpdir(), 'standin-moved-'));
    try {
      const shots = path.join(dir, 'below-fold-rush-1', 'shots');
      await mkdir(shots, { recursive: true });
      for (let i = 1; i <= 9; i++)
        await writeFile(path.join(shots, `${String(i).padStart(4, '0')}.png`), TINY_PNG);
      const file = await buildViewer(dir, await reportFromDisk(dir), { bundle: true });
      const moved = path.join(elsewhere, 'shared.html');
      await cp(file, moved);
      const data = embedded(await readFile(moved, 'utf8'));
      const key = 'below-fold-rush-1/shots/0001.png';
      expect(data.shots?.[key]).toBe(`data:image/png;base64,${TINY_PNG.toString('base64')}`);
    } finally {
      await rm(dir, { recursive: true, force: true });
      await rm(elsewhere, { recursive: true, force: true });
    }
  });

  it('escapes embedded JSON so page text cannot close the script', () => {
    const s = safeJson({ t: '</script><script>alert(1)</script> ' });
    expect(s).not.toContain('</script>');
    expect(JSON.parse(s)).toEqual({ t: '</script><script>alert(1)</script> ' });
  });
});
