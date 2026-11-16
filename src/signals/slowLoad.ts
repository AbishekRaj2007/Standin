import type { Detector } from './types.js';
import { signal, steps } from './types.js';

export const DEFAULT_SLOW_LOAD_MS = 3000;

/** A navigation or response over the threshold (A5, PLAN.md 5.6). */
export function slowLoadDetector(thresholdMs = DEFAULT_SLOW_LOAD_MS): Detector {
  return (events) =>
    steps(events).flatMap((s) => {
      const m = s.measurements;
      const settle = m.change && m.change.kind !== 'none' ? m.change.settleMs : 0;
      const slowest = Math.max(settle, ...m.slowResponses.map((r) => r.ms));
      return slowest > thresholdMs
        ? [
            signal(
              s,
              'slow_load',
              `took ${(slowest / 1000).toFixed(1)} s (threshold ${thresholdMs / 1000} s)`,
            ),
          ]
        : [];
    });
}
