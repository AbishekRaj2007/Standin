import type { StepEvent } from '../types/index.js';
import type { Detector, Signal } from './types.js';
import { pagePath, signal, steps } from './types.js';

export const REPEAT_WINDOW = 3;

function identity(s: StepEvent): string | null {
  if (s.output.action.type !== 'click') return null;
  const el = s.measurements.element;
  const what = el ? `${el.selector ?? el.tag}|${el.text}` : s.output.action.target;
  return `${pagePath(s.measurements.url)}|${what}`;
}

/** The same target clicked again within a few steps (A5). */
export const detectRepeatClick: Detector = (events) => {
  const all = steps(events);
  const out: Signal[] = [];
  all.forEach((s, i) => {
    const id = identity(s);
    if (!id) return;
    const prev = all.slice(Math.max(0, i - REPEAT_WINDOW), i).find((p) => identity(p) === id);
    if (prev) out.push(signal(s, 'repeat_click', `same target as step ${prev.step}`));
  });
  return out;
};
