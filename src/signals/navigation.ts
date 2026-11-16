import type { Detector, Signal } from './types.js';
import { pagePath, signal, steps } from './types.js';

/** Back navigation, or returning to a URL already visited (A5). */
export const detectBacktrack: Detector = (events) => {
  const all = steps(events);
  const visited = new Set<string>();
  const out: Signal[] = [];
  for (const s of all) {
    visited.add(s.measurements.url);
    const c = s.measurements.change;
    if (s.output.action.type === 'back') {
      out.push(signal(s, 'backtrack', 'pressed back', pagePath(s.measurements.url)));
    } else if (c?.navigated && c.urlAfter !== c.urlBefore && visited.has(c.urlAfter)) {
      out.push(signal(s, 'backtrack', `returned to ${pagePath(c.urlAfter)}`, pagePath(c.urlAfter)));
    }
    if (c) visited.add(c.urlAfter);
  }
  return out;
};

/** The same sequence of pages more than once, e.g. A, B, A, B (A5). */
export const detectLoop: Detector = (events) => {
  const all = steps(events);
  // Page sequence with consecutive duplicates removed, remembering where each page began.
  const seq: { page: string; step: (typeof all)[number] }[] = [];
  for (const s of all) {
    const after = s.measurements.change?.urlAfter;
    const page = pagePath(after ?? s.measurements.url);
    if (seq.at(-1)?.page !== page) seq.push({ page, step: s });
  }
  const out: Signal[] = [];
  const reported = new Set<string>();
  for (let len = 2; len <= 4; len++) {
    for (let i = 0; i + 2 * len <= seq.length; i++) {
      const a = seq.slice(i, i + len).map((x) => x.page);
      const b = seq.slice(i + len, i + 2 * len).map((x) => x.page);
      const key = a.join(' > ');
      const set = [...new Set(a)].sort().join();
      if (a.join() === b.join() && new Set(a).size === len && !reported.has(set)) {
        reported.add(set);
        const at = seq[i + len]!.step;
        out.push(signal(at, 'loop', `visited ${key} twice in a row`, key));
      }
    }
  }
  return out;
};
