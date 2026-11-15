import { existsSync } from 'node:fs';
import path from 'node:path';
import type { StepModel } from '../agent/claude.js';
import {
  addWriteUps,
  formatSummary,
  readReport,
  reportFromDisk,
  REPORT_FILE,
  writeReport,
  type Report,
} from '../report/index.js';
import type { DetectOptions } from '../signals/index.js';
import type { Io } from './confirm.js';
import { readSession } from '../types/index.js';

export interface ReportCommandOptions extends DetectOptions {
  /** Ask Claude for fresh write-ups (spends API money). */
  writeUpModel?: StepModel | null;
  /** Called to build report.html once the viewer exists (Phase 7). */
  buildViewer?: (sessionDir: string, report: Report) => Promise<string>;
}

/**
 * Rebuild signals and the report from existing events, with no browser
 * (PLAN.md 6.7, CLAUDE.md rule 5). Earlier write-ups are kept by finding id
 * unless new ones are requested.
 */
export async function reportCommand(
  sessionDir: string,
  opts: ReportCommandOptions,
  io: Io,
): Promise<Report> {
  const session = await readSession(sessionDir);
  if (session.runs.length && session.runs.every((r) => !existsSync(path.join(sessionDir, r.dir)))) {
    throw new Error(
      `${sessionDir} was cleaned up after its report was made: the screenshots and step logs are gone, ` +
        'so it cannot be rebuilt. report.html, report.pdf and report.md are in that folder. ' +
        'Use --keep-raw on future runs to keep the raw data.',
    );
  }
  let report = await reportFromDisk(sessionDir, opts);
  if (opts.writeUpModel) {
    const r = await addWriteUps(report, opts.writeUpModel);
    report = r.report;
    if (r.rejected) io.out(`${r.rejected} write-up(s) failed validation and were left out.`);
  } else if (existsSync(path.join(sessionDir, REPORT_FILE))) {
    const old = await readReport(sessionDir).catch(() => null);
    const byId = new Map(old?.findings.map((f) => [f.id, f.writeUp]) ?? []);
    report = {
      ...report,
      findings: report.findings.map((f) => ({ ...f, writeUp: byId.get(f.id) ?? null })),
    };
  }
  const jsonPath = await writeReport(sessionDir, report);
  const shown = opts.buildViewer ? await opts.buildViewer(sessionDir, report) : jsonPath;
  io.out(formatSummary(report, shown));
  return report;
}
