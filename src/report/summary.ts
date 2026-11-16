import type { Severity } from '../types/index.js';
import type { Report } from './build.js';

const ORDER: Severity[] = ['blocker', 'major', 'minor'];

/** Terminal summary after a session (PLAN.md 6.6): completion, then findings by severity. */
export function formatSummary(report: Report, reportPath: string, maxPerSeverity = 5): string {
  const lines: string[] = [];
  lines.push(`Task: ${report.task}`);
  lines.push('Task completion (simulated):');
  for (const [persona, c] of Object.entries(report.completion)) {
    lines.push(`  ${persona.padEnd(10)} ${c.done}/${c.total} completed`);
  }
  lines.push('');
  if (report.findings.length === 0) {
    lines.push(
      'No findings. That is not proof the app is easy to use; it is what these simulated runs saw.',
    );
  }
  for (const sev of ORDER) {
    const fs = report.findings.filter((f) => f.severity === sev);
    if (!fs.length) continue;
    lines.push(`${sev.toUpperCase()} (${fs.length})`);
    for (const f of fs.slice(0, maxPerSeverity)) {
      const title = f.writeUp?.title ?? f.summary;
      const o = f.writeUp?.citedStep ?? f.occurrences[0]!;
      const agree = f.agreement ? ', harness and persona agree' : '';
      lines.push(
        `  - ${title} [${f.confidence.runsAffected}/${f.confidence.totalRuns} runs${agree}] ` +
          `see ${o.runId} step ${o.step}`,
      );
    }
    if (fs.length > maxPerSeverity) lines.push(`  ... and ${fs.length - maxPerSeverity} more`);
  }
  lines.push('');
  lines.push(`Cost: $${report.totalCostUsd.toFixed(4)}`);
  lines.push(`Report: ${reportPath}`);
  lines.push('Findings are simulated hypotheses from AI personas, not observations of real users.');
  return lines.join('\n');
}
