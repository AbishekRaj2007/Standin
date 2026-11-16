import type { Detector, Signal } from './types.js';
import { pagePath, signal, steps } from './types.js';

export const CLOSE_READS_THRESHOLD = 3;

/** Three or more read_closely actions on one URL (A5, PLAN.md 5.9). */
export const detectCloseReads: Detector = (events) => {
  const byPage = new Map<string, ReturnType<typeof steps>>();
  for (const s of steps(events)) {
    if (s.output.action.type !== 'read_closely') continue;
    const p = pagePath(s.measurements.url);
    byPage.set(p, [...(byPage.get(p) ?? []), s]);
  }
  const out: Signal[] = [];
  for (const [page, reads] of byPage) {
    if (reads.length >= CLOSE_READS_THRESHOLD) {
      const at = reads[CLOSE_READS_THRESHOLD - 1]!;
      out.push(signal(at, 'close_reads', `${reads.length} close reads on ${page}`, page));
    }
  }
  return out;
};
