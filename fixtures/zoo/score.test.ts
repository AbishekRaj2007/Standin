import { rm } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { formatPlan, runScore, scorePlan, SCORE_DEFAULTS, type ScoreOptions } from './score.js';
import { loadManifest } from './manifest.js';
import { reportFromDisk } from '../../src/report/build.js';
import { computeMetrics, formatScoreTable, matchFindings } from '../../src/score/index.js';
import type { Io } from '../../src/cli/confirm.js';
import { sessionFromRecordings } from '../../test/support/sessionFromRecordings.js';

const opts = (over: Partial<ScoreOptions> = {}): ScoreOptions => ({
  ...SCORE_DEFAULTS,
  dryRun: true,
  yes: false,
  writeUps: false,
  allowSleep: true,
  now: new Date(Date.UTC(2026, 10, 16)),
  ...over,
});

describe('8.2 standin score', () => {
  it('a dry run prints the plan and exits without spending', async () => {
    const out: string[] = [];
    let asked = false;
    const io: Io = {
      out: (l) => out.push(l),
      err: (l) => out.push(l),
      confirm: async () => ((asked = true), false),
    };
    expect(await runScore(opts(), io)).toBeNull();
    expect(asked).toBe(false);
    const text = out.join('\n');
    expect(text).toMatch(/12 row\(s\) x 3 persona\(s\) x 2 run\(s\) = 72 runs/);
    expect(text).toMatch(/Estimated cost: \$\d+\.\d\d/);
    expect(text).toContain('scores/2026-11-16');
  });

  it('uses a measured cost per run when given, and checks row ids', () => {
    const p = scorePlan(opts({ rows: ['clean', 'dead-button'], costPerRun: 0.5 }));
    expect(p.totalRuns).toBe(12);
    expect(p.estimateUsd).toBe(6);
    expect(formatPlan(p, opts())).toMatch(/measured cost per run/);
    expect(() => scorePlan(opts({ rows: ['nope'] }))).toThrow(/Unknown matrix row/);
  });
});

describe('8.3 matching findings to planted defects', () => {
  it('matches by page and expected signals on saved sessions', async () => {
    const manifest = loadManifest();
    const pick = (ids: string[]) => manifest.filter((d) => ids.includes(d.id));
    const cases: [string, string, boolean][] = [
      ['dead-button-rush', 'dead-button', true],
      ['silent-form-error-rush', 'silent-form-error', true],
      ['slow-endpoint-signal', 'slow-endpoint', true],
      ['tiny-tap-target-signal', 'tiny-tap-target', true],
      ['tiny-tap-target-rush', 'tiny-tap-target', false],
      ['misleading-link-asha', 'misleading-link', true],
      ['jargon-label-asha', 'jargon-label', true],
      ['below-fold-rush', 'below-fold-submit', true],
    ];
    for (const [rec, defect, expected] of cases) {
      const { dir } = await sessionFromRecordings([[rec, 1]]);
      try {
        const report = await reportFromDisk(dir);
        const m = matchFindings(report.findings, pick([defect]));
        expect(m.matched[defect]!.length > 0, `${rec} -> ${defect}`).toBe(expected);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    }
  });
});

describe('8.4 metrics', () => {
  it('recall, clean-build false positives and give-up rates', async () => {
    const manifest = loadManifest();
    const sessions = await Promise.all([
      sessionFromRecordings([['clean-rush', 2]]),
      sessionFromRecordings([
        ['dead-button-rush', 1],
        ['clean-rush', 1],
      ]),
      sessionFromRecordings([['tiny-tap-target-rush', 1]]),
    ]);
    try {
      const reports = await Promise.all(sessions.map((s) => reportFromDisk(s.dir)));
      const s = computeMetrics(
        [
          { rowId: 'clean', defects: [], report: reports[0]!, sessionDir: 'a' },
          {
            rowId: 'dead-button',
            defects: manifest.filter((d) => d.id === 'dead-button'),
            report: reports[1]!,
            sessionDir: 'b',
          },
          {
            rowId: 'tiny-tap-target',
            defects: manifest.filter((d) => d.id === 'tiny-tap-target'),
            report: reports[2]!,
            sessionDir: 'c',
          },
        ],
        '2026-11-16',
      );
      expect(s.recall.perDefect['dead-button']).toEqual({ found: 1, rows: 1, recall: 1 });
      expect(s.recall.perDefect['tiny-tap-target']).toEqual({ found: 0, rows: 1, recall: 0 });
      expect(s.recall.overall).toBe(0.5);
      expect(s.falsePositives).toEqual({ cleanRows: 1, findings: 0, majorOrWorse: 0 });
      expect(s.giveUpRate.rush!.clean).toEqual({ gaveUp: 0, runs: 2, rate: 0 });
      expect(s.giveUpRate.rush!.defective).toEqual({ gaveUp: 1, runs: 3, rate: 1 / 3 });
      expect(s.rows[2]!.missed).toEqual(['tiny-tap-target']);
      const table = formatScoreTable(s);
      expect(table).toContain('dead-button');
      expect(table).toContain('50%');
    } finally {
      for (const x of sessions) await rm(x.dir, { recursive: true, force: true });
    }
  });
});
