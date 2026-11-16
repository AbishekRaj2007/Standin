import type { Detector, Signal } from './types.js';
import { signal, steps } from './types.js';

/**
 * Console errors, failed requests, visible validation errors, and form submits
 * after which nothing changed or the same form came back with no message (A5).
 */
export const detectErrors: Detector = (events) => {
  const out: Signal[] = [];
  for (const s of steps(events)) {
    const m = s.measurements;
    if (m.consoleErrors.length)
      out.push(signal(s, 'error', `console error: ${m.consoleErrors[0]}`));
    if (m.failedRequests.length) {
      const f = m.failedRequests[0]!;
      out.push(signal(s, 'error', `request failed: ${f.method} ${f.url} ${f.status ?? f.error}`));
    }
    if (m.formSubmit) {
      if (m.change?.kind === 'none') {
        out.push(signal(s, 'error', 'form submitted but nothing changed'));
      } else if (m.sameFormAfter && m.visibleErrorTexts.length === 0) {
        out.push(signal(s, 'error', 'form came back with no error message (silent failure)'));
      } else if (m.sameFormAfter) {
        out.push(signal(s, 'error', `validation error shown: ${m.visibleErrorTexts[0]}`));
      }
    }
  }
  return out;
};
