import type { Detector, Signal } from './types.js';
import { signal, steps } from './types.js';

/**
 * Expectation mismatch: the persona says its last action did not do what it
 * expected. Attributed to the step whose action failed, quoting the next step.
 */
export const detectExpectationMismatch: Detector = (events) => {
  const all = steps(events);
  const out: Signal[] = [];
  all.forEach((s, i) => {
    if (s.output.expectation_met !== 'no' || i === 0) return;
    const prev = all[i - 1]!;
    out.push({
      ...signal(prev, 'expectation_mismatch', `expected: ${prev.output.expectation}`),
      quote: s.output.thought || s.output.sees,
    });
  });
  return out;
};

/** A word or label on screen the persona said it did not understand. */
export const detectUnknownTerms: Detector = (events) =>
  steps(events).flatMap((s) =>
    s.output.unknown_terms.map((term) => ({
      ...signal(s, 'unknown_term', `did not understand "${term}"`, term),
      quote: s.output.thought || null,
    })),
  );
