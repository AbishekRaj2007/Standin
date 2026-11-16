import type { Detector } from './types.js';
import { signal, steps } from './types.js';

/** A click followed by no navigation, network call, DOM change or field focus (A5). */
export const detectDeadClick: Detector = (events) =>
  steps(events)
    .filter((s) => s.output.action.type === 'click' && s.measurements.change?.kind === 'none')
    .map((s) =>
      signal(s, 'dead_click', 'click caused no navigation, request, DOM change or focus'),
    );
