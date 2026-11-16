import { z } from 'zod';
import { StepOutput } from './step.js';
import { Measurements } from './measurements.js';
import { Persona, Traits } from './persona.js';

export const Usage = z.object({
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  cacheReadTokens: z.number().int().nonnegative(),
  cacheWriteTokens: z.number().int().nonnegative(),
  costUsd: z.number().nonnegative(),
});
export type Usage = z.infer<typeof Usage>;

export const PatienceLevel = z.enum(['fine', 'restless', 'about_to_leave', 'gone']);
export type PatienceLevel = z.infer<typeof PatienceLevel>;

export const PlatformInfo = z.object({
  os: z.string(),
  arch: z.string(),
  chip: z.string().nullable(),
  node: z.string(),
});

export const SessionStartEvent = z.object({
  kind: z.literal('start'),
  runId: z.string(),
  at: z.string(),
  url: z.string(),
  task: z.string(),
  persona: Persona,
  traits: Traits,
  seed: z.number().int(),
  cpuSlowdown: z.number().positive().nullable(),
  model: z.string(),
  effort: z.string(),
  platform: PlatformInfo,
});

export const StepEvent = z.object({
  kind: z.literal('step'),
  step: z.number().int().positive(),
  at: z.string(),
  screenshot: z.string(),
  screenshotScale: z.number().positive(),
  closeReadShot: z.string().nullable().default(null),
  output: StepOutput,
  measurements: Measurements,
  usage: Usage,
  modelMs: z.number().nonnegative(),
  retries: z.number().int().nonnegative().default(0),
  personaSeconds: z.number().nonnegative(),
  patienceRemaining: z.number(),
  patienceLevel: PatienceLevel,
});

export const RunOutcome = z.enum([
  'done',
  'gave_up',
  'out_of_patience',
  'step_cap',
  'cost_cap',
  'error',
  'stopped',
]);
export type RunOutcome = z.infer<typeof RunOutcome>;

export const RunEndEvent = z.object({
  kind: z.literal('end'),
  at: z.string(),
  outcome: RunOutcome,
  reason: z.string(),
  steps: z.number().int().nonnegative(),
  totalUsage: Usage,
  personaSeconds: z.number().nonnegative(),
});

export const Event = z.discriminatedUnion('kind', [SessionStartEvent, StepEvent, RunEndEvent]);
export type Event = z.infer<typeof Event>;
export type StartEvent = z.infer<typeof SessionStartEvent>;
export type StepEvent = z.infer<typeof StepEvent>;
export type EndEvent = z.infer<typeof RunEndEvent>;
