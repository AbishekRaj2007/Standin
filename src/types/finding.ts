import { z } from 'zod';

export const Severity = z.enum(['blocker', 'major', 'minor']);
export type Severity = z.infer<typeof Severity>;

export const Occurrence = z.object({
  runId: z.string(),
  persona: z.string(),
  step: z.number().int().positive(),
  signalType: z.string(),
  quote: z.string().nullable(),
});
export type Occurrence = z.infer<typeof Occurrence>;

export const WriteUp = z.object({
  title: z.string(),
  description: z.string(),
  suggestedFix: z.string(),
  citedStep: z.object({ runId: z.string(), step: z.number().int().positive() }),
});
export type WriteUp = z.infer<typeof WriteUp>;

/** A clustered, ranked hypothesis. Never a fact about real users (CLAUDE.md rule 7). */
export const Finding = z.object({
  id: z.string(),
  simulated: z.literal(true),
  page: z.string(),
  target: z.string(),
  signalTypes: z.array(z.string()).min(1),
  severity: Severity,
  endedRun: z.boolean(),
  agreement: z.boolean(),
  confidence: z.object({
    runsAffected: z.number().int().nonnegative(),
    totalRuns: z.number().int().positive(),
    share: z.number().min(0).max(1),
  }),
  personas: z.array(z.string()),
  occurrences: z.array(Occurrence).min(1),
  summary: z.string(),
  writeUp: WriteUp.nullable(),
});
export type Finding = z.infer<typeof Finding>;
