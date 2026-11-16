import { rm } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { clusterSignals, normalizePage, type RunSignals } from './cluster.js';
import { severityOf } from './severity.js';
import { Report, reportFromDisk, writeReport, readReport } from './build.js';
import { Finding } from '../types/index.js';
import type { Signal } from '../signals/types.js';
import { sessionFromRecordings } from '../../test/support/sessionFromRecordings.js';

const dead = (step: number): Signal => ({
  type: 'dead_click',
  step,
  page: '/signup',
  target: 'Create account',
  evidence: 'x',
  quote: null,
  agreement: true,
});

describe('6.2 clustering', () => {
  it('the same dead button in three runs becomes one finding with three occurrences', () => {
    const runs: RunSignals[] = [1, 2, 3].map((i) => ({
      runId: `r${i}`,
      persona: i === 3 ? 'asha' : 'rush',
      outcome: 'gave_up',
      lastStep: 10,
      signals: [dead(8), { ...dead(9), target: '  create   ACCOUNT ' }].slice(0, i === 1 ? 2 : 1),
    }));
    const c = clusterSignals(runs);
    expect(c).toHaveLength(1);
    expect(c[0]!.runIds).toEqual(['r1', 'r2', 'r3']);
    expect(c[0]!.occurrences).toHaveLength(4);
    expect(c[0]!.personas).toEqual(['rush', 'asha']);
    expect(c[0]!.endedRun).toBe(true);
  });
  it('separates by page and type', () => {
    const c = clusterSignals([
      {
        runId: 'r',
        persona: 'p',
        outcome: 'done',
        lastStep: 20,
        signals: [dead(1), { ...dead(2), page: '/x' }, { ...dead(3), type: 'repeat_click' }],
      },
    ]);
    expect(c).toHaveLength(3);
    expect(c.every((x) => !x.endedRun)).toBe(true);
  });
  it('normalizes ids in paths', () => {
    expect(normalizePage('/projects/12/invite')).toBe('/projects/:id/invite');
    expect(normalizePage('/')).toBe('/');
  });
});

describe('6.3 severity', () => {
  it('blocker needs an ended run and agreement', () => {
    expect(severityOf({ endedRun: true, agreement: true, share: 1 })).toBe('blocker');
    expect(severityOf({ endedRun: true, agreement: false, share: 1 })).toBe('major');
    expect(severityOf({ endedRun: false, agreement: true, share: 0.5 })).toBe('major');
    expect(severityOf({ endedRun: false, agreement: false, share: 1 })).toBe('minor');
    expect(severityOf({ endedRun: true, agreement: true, share: 0.1 })).toBe('minor');
  });
});

describe('6.4 report.json', () => {
  it('builds a validated report from a session of recordings', async () => {
    const { dir } = await sessionFromRecordings([
      ['dead-button-rush', 3],
      ['clean-rush', 2],
      ['jargon-label-asha', 1],
    ]);
    try {
      const report = await reportFromDisk(dir);
      expect(Report.safeParse(report).success).toBe(true);
      expect(report.totalRuns).toBe(6);
      expect(report.completion.rush).toEqual({ done: 2, total: 5 });
      for (const f of report.findings) expect(Finding.safeParse(f).success).toBe(true);
      const top = report.findings[0]!;
      expect(top.severity).toBe('blocker');
      expect(top.page).toBe('/signup');
      expect(top.confidence).toEqual({ runsAffected: 3, totalRuns: 6, share: 0.5 });
      expect(top.occurrences.every((o) => o.runId.startsWith('dead-button-rush'))).toBe(true);
      expect(report.note).toMatch(/Simulated/);
      await writeReport(dir, report);
      expect(await readReport(dir)).toEqual(report);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
