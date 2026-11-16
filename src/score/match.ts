import type { Finding, SignalType } from '../types/index.js';

/** What scoring needs to know about a planted defect (from the zoo manifest). */
export interface PlantedDefect {
  id: string;
  pages: string[];
  signals: SignalType[];
}

export function pathMatches(pattern: string, path: string): boolean {
  const re = new RegExp(
    '^' + pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/:[a-z]+/gi, '[^/]+') + '/?$',
  );
  return re.test(path);
}

/** A finding matches a defect when it is on one of its pages with an expected signal (PLAN.md 8.3). */
export function findingMatches(f: Finding, d: PlantedDefect): boolean {
  return (
    d.pages.some((p) => pathMatches(p, f.page)) &&
    f.signalTypes.some((t) => (d.signals as string[]).includes(t))
  );
}

export interface MatchResult {
  /** defect id -> ids of findings that match it */
  matched: Record<string, string[]>;
  /** findings that match no active defect */
  unmatched: string[];
}

export function matchFindings(findings: Finding[], active: PlantedDefect[]): MatchResult {
  const matched: Record<string, string[]> = Object.fromEntries(active.map((d) => [d.id, []]));
  const unmatched: string[] = [];
  for (const f of findings) {
    const hits = active.filter((d) => findingMatches(f, d));
    hits.forEach((d) => matched[d.id]!.push(f.id));
    if (!hits.length) unmatched.push(f.id);
  }
  return { matched, unmatched };
}
