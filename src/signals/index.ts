import type { Event } from '../types/index.js';
import { isPersonaSignal } from '../types/index.js';
import { detectCloseReads } from './closeReads.js';
import { detectDeadClick } from './deadClick.js';
import { detectErrors } from './errors.js';
import { detectGaveUp } from './gaveUp.js';
import { detectBacktrack, detectLoop } from './navigation.js';
import { detectExpectationMismatch, detectUnknownTerms } from './persona.js';
import { detectRepeatClick } from './repeatClick.js';
import { DEFAULT_SLOW_LOAD_MS, slowLoadDetector } from './slowLoad.js';
import { detectSmallTapTarget } from './tapTarget.js';
import type { Detector, Signal } from './types.js';

export * from './types.js';
export { DEFAULT_SLOW_LOAD_MS } from './slowLoad.js';

export interface DetectOptions {
  slowLoadMs?: number;
}

export function allDetectors(opts: DetectOptions = {}): Detector[] {
  return [
    detectDeadClick,
    detectRepeatClick,
    detectBacktrack,
    detectLoop,
    slowLoadDetector(opts.slowLoadMs ?? DEFAULT_SLOW_LOAD_MS),
    detectErrors,
    detectSmallTapTarget,
    detectCloseReads,
    detectExpectationMismatch,
    detectUnknownTerms,
    detectGaveUp,
  ];
}

/**
 * Every detector over one run, sorted by step. A step where a harness signal and
 * a persona signal coincide is marked `agreement` (PLAN.md 5.11): the strongest
 * evidence the tool has.
 */
export function detectAll(events: Event[], opts: DetectOptions = {}): Signal[] {
  const signals = allDetectors(opts).flatMap((d) => d(events));
  const byStep = new Map<number, Signal[]>();
  for (const s of signals) byStep.set(s.step, [...(byStep.get(s.step) ?? []), s]);
  for (const group of byStep.values()) {
    const both =
      group.some((s) => isPersonaSignal(s.type)) && group.some((s) => !isPersonaSignal(s.type));
    for (const s of group) s.agreement = both;
  }
  return signals.sort((a, b) => a.step - b.step || a.type.localeCompare(b.type));
}
