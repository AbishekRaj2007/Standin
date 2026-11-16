import type { Action, Persona, Traits } from '../types/index.js';

/**
 * Simulated seconds each action costs a persona (PLAN.md 4.2). Pure. Model time is
 * never an input, so a slow API response can never cost the persona anything (A10).
 */
export const TIME = {
  /** Looking at the screen before acting. */
  glance: 1,
  click: 1.5,
  tap: 2,
  scroll: 1,
  back: 1,
  typeBase: 1,
  perChar: 0.25,
  readBase: 1,
  /** Harness settle overhead included in measured elapsed time; not real waiting. */
  harnessOverheadMs: 600,
} as const;

export interface ChargeInput {
  action: Action;
  /** Real wall-clock time the action and page settling took. */
  realElapsedMs: number;
  /** Words in a read_closely region, counted by the harness from the DOM. */
  regionWordCount: number | null;
  traits: Traits;
  persona: Persona;
}

export function readingSeconds(words: number, wpm: number): number {
  return (words / wpm) * 60;
}

export function waitingSeconds(realElapsedMs: number, persona: Persona): number {
  return (Math.max(0, realElapsedMs - TIME.harnessOverheadMs) / 1000) * persona.waitPenalty;
}

export function chargeSeconds(i: ChargeInput): number {
  const a = i.action;
  const wait = waitingSeconds(i.realElapsedMs, i.persona);
  switch (a.type) {
    case 'click':
      return TIME.glance + (i.persona.device.hasTouch ? TIME.tap : TIME.click) + wait;
    case 'type':
      return TIME.glance + TIME.typeBase + a.text.length * TIME.perChar + wait;
    case 'scroll':
      return TIME.glance + TIME.scroll + wait;
    case 'back':
      return TIME.glance + TIME.back + wait;
    case 'wait':
      // A deliberate wait is all waiting: no harness overhead to subtract.
      return (i.realElapsedMs / 1000) * i.persona.waitPenalty;
    case 'read_closely':
      return TIME.readBase + readingSeconds(i.regionWordCount ?? 0, i.traits.readingWpm);
    case 'give_up':
    case 'done':
      return TIME.glance;
  }
}
