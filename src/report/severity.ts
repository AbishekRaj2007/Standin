import type { Severity } from '../types/index.js';

export interface SeverityInput {
  endedRun: boolean;
  share: number;
  agreement: boolean;
}

/**
 * Rank by whether it ended runs, the share of runs affected, and whether harness
 * and persona signals agree (PLAN.md 6.3). A blocker needs both kinds of signal to
 * agree (A9: high severity needs a harness and a persona signal).
 */
export function severityOf(i: SeverityInput): Severity {
  if (i.endedRun && i.agreement && i.share >= 1 / 3) return 'blocker';
  if ((i.endedRun || i.agreement) && i.share >= 1 / 3) return 'major';
  if (i.share >= 0.5 && (i.endedRun || i.agreement)) return 'major';
  return 'minor';
}

const RANK: Record<Severity, number> = { blocker: 0, major: 1, minor: 2 };

export function compareFindings(
  a: SeverityInput & { severity: Severity; occurrences: number },
  b: SeverityInput & { severity: Severity; occurrences: number },
): number {
  return (
    RANK[a.severity] - RANK[b.severity] ||
    Number(b.endedRun) - Number(a.endedRun) ||
    b.share - a.share ||
    Number(b.agreement) - Number(a.agreement) ||
    b.occurrences - a.occurrences
  );
}
