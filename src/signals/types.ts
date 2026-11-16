import type { Event, SignalType, StepEvent } from '../types/index.js';

export type { SignalType } from '../types/index.js';

/** One friction signal at one step (PLAN.md 5.2). */
export interface Signal {
  type: SignalType;
  step: number;
  /** URL path of the page the step started on. */
  page: string;
  /** What it happened to, in plain words (a button label, a field, a page). */
  target: string;
  evidence: string;
  /** Persona's own words at that step, if any. */
  quote: string | null;
  /** Set by detectAll when a harness and a persona signal share the step. */
  agreement?: boolean;
}

export type Detector = (events: Event[]) => Signal[];

export function steps(events: Event[]): StepEvent[] {
  return events.filter((e): e is StepEvent => e.kind === 'step');
}

export function pagePath(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

export function targetOf(s: StepEvent): string {
  const a = s.output.action;
  if (a.type === 'click') return s.measurements.element?.text || a.target;
  if (a.type === 'type') return s.measurements.element?.text || 'a text field';
  return pagePath(s.measurements.url);
}

export function signal(
  s: StepEvent,
  type: SignalType,
  evidence: string,
  target = targetOf(s),
): Signal {
  return {
    type,
    step: s.step,
    page: pagePath(s.measurements.url),
    target,
    evidence,
    quote: s.output.thought || null,
  };
}
