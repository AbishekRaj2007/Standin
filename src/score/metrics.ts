import { z } from 'zod';
import type { Report } from '../report/build.js';
import { matchFindings, type PlantedDefect } from './match.js';

export interface RowResult {
  rowId: string;
  defects: PlantedDefect[];
  report: Report;
  sessionDir: string;
}

const Rate = z.object({ gaveUp: z.number().int(), runs: z.number().int(), rate: z.number() });

export const ScoreSummary = z.object({
  date: z.string(),
  model: z.string(),
  rows: z.array(
    z.object({
      id: z.string(),
      defects: z.array(z.string()),
      sessionDir: z.string(),
      runs: z.number().int(),
      findings: z.number().int(),
      found: z.array(z.string()),
      missed: z.array(z.string()),
      unmatchedFindings: z.number().int(),
    }),
  ),
  recall: z.object({
    perDefect: z.record(
      z.string(),
      z.object({ found: z.number().int(), rows: z.number().int(), recall: z.number() }),
    ),
    overall: z.number(),
  }),
  falsePositives: z.object({
    cleanRows: z.number().int(),
    findings: z.number().int(),
    majorOrWorse: z.number().int(),
  }),
  giveUpRate: z.record(z.string(), z.object({ clean: Rate, defective: Rate })),
  costUsd: z.number(),
});
export type ScoreSummary = z.infer<typeof ScoreSummary>;

const GAVE_UP = new Set(['gave_up', 'out_of_patience']);

/** Recall, false positives on the clean build, give-up rate per persona (PLAN.md 8.4). */
export function computeMetrics(rows: RowResult[], date: string): ScoreSummary {
  const perDefect: ScoreSummary['recall']['perDefect'] = {};
  const give: ScoreSummary['giveUpRate'] = {};
  let fpFindings = 0;
  let fpMajor = 0;
  let cleanRows = 0;
  const outRows = rows.map((row) => {
    const m = matchFindings(row.report.findings, row.defects);
    const found = row.defects.filter((d) => m.matched[d.id]!.length > 0).map((d) => d.id);
    const missed = row.defects.filter((d) => !found.includes(d.id)).map((d) => d.id);
    for (const d of row.defects) {
      const p = (perDefect[d.id] ??= { found: 0, rows: 0, recall: 0 });
      p.rows++;
      if (found.includes(d.id)) p.found++;
    }
    const clean = row.defects.length === 0;
    if (clean) {
      cleanRows++;
      fpFindings += row.report.findings.length;
      fpMajor += row.report.findings.filter((f) => f.severity !== 'minor').length;
    }
    for (const r of row.report.runs) {
      const g = (give[r.persona] ??= {
        clean: { gaveUp: 0, runs: 0, rate: 0 },
        defective: { gaveUp: 0, runs: 0, rate: 0 },
      });
      const bucket = clean ? g.clean : g.defective;
      bucket.runs++;
      if (GAVE_UP.has(r.outcome)) bucket.gaveUp++;
    }
    return {
      id: row.rowId,
      defects: row.defects.map((d) => d.id),
      sessionDir: row.sessionDir,
      runs: row.report.totalRuns,
      findings: row.report.findings.length,
      found,
      missed,
      unmatchedFindings: m.unmatched.length,
    };
  });
  for (const p of Object.values(perDefect)) p.recall = p.rows ? p.found / p.rows : 0;
  for (const g of Object.values(give))
    for (const b of [g.clean, g.defective]) b.rate = b.runs ? b.gaveUp / b.runs : 0;
  const recalls = Object.values(perDefect).map((p) => p.recall);
  return ScoreSummary.parse({
    date,
    model: rows[0]?.report.model ?? 'unknown',
    rows: outRows,
    recall: {
      perDefect,
      overall: recalls.length ? recalls.reduce((a, b) => a + b, 0) / recalls.length : 0,
    },
    falsePositives: { cleanRows, findings: fpFindings, majorOrWorse: fpMajor },
    giveUpRate: give,
    costUsd: rows.reduce((s, r) => s + r.report.totalCostUsd, 0),
  });
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function formatScoreTable(s: ScoreSummary): string {
  const lines = [`Zoo score ${s.date} (${s.model}), cost $${s.costUsd.toFixed(2)}`, ''];
  lines.push('Recall per defect');
  for (const [id, p] of Object.entries(s.recall.perDefect).sort()) {
    lines.push(
      `  ${id.padEnd(20)} ${String(p.found).padStart(2)}/${p.rows} ${pct(p.recall).padStart(5)}`,
    );
  }
  lines.push(`  ${'overall'.padEnd(20)}      ${pct(s.recall.overall).padStart(5)}`);
  lines.push('');
  lines.push(
    `False positives on the clean build: ${s.falsePositives.findings} finding(s), ` +
      `${s.falsePositives.majorOrWorse} major or worse (${s.falsePositives.cleanRows} clean row(s))`,
  );
  lines.push('');
  lines.push('Give-up rate     clean   defective');
  for (const [p, g] of Object.entries(s.giveUpRate).sort()) {
    lines.push(
      `  ${p.padEnd(12)} ${pct(g.clean.rate).padStart(6)} ${pct(g.defective.rate).padStart(10)}` +
        `   (${g.clean.gaveUp}/${g.clean.runs}, ${g.defective.gaveUp}/${g.defective.runs})`,
    );
  }
  return lines.join('\n');
}
