import type { Detector } from './types.js';
import { signal, steps } from './types.js';

/** The persona gave up, or ran out of patience (PLAN.md 5.10). */
export const detectGaveUp: Detector = (events) => {
  const end = events.find((e) => e.kind === 'end');
  const all = steps(events);
  const last = all.at(-1);
  if (!last) return [];
  if (last.output.action.type === 'give_up') {
    return [
      {
        ...signal(last, 'gave_up', `gave up: ${last.output.action.reason}`),
        quote: last.output.action.reason,
      },
    ];
  }
  if (end?.kind === 'end' && end.outcome === 'out_of_patience') {
    return [signal(last, 'gave_up', 'ran out of patience')];
  }
  return [];
};
