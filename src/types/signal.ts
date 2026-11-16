import { z } from 'zod';

export const HARNESS_SIGNALS = [
  'dead_click',
  'repeat_click',
  'backtrack',
  'loop',
  'slow_load',
  'error',
  'small_tap_target',
  'close_reads',
] as const;
export const PERSONA_SIGNALS = ['expectation_mismatch', 'unknown_term', 'gave_up'] as const;

export const SignalType = z.enum([...HARNESS_SIGNALS, ...PERSONA_SIGNALS]);
export type SignalType = z.infer<typeof SignalType>;

export function isPersonaSignal(t: SignalType): boolean {
  return (PERSONA_SIGNALS as readonly string[]).includes(t);
}
