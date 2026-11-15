import { z } from 'zod';

export const Effort = z.enum(['low', 'medium', 'high', 'xhigh', 'max']);
export type Effort = z.infer<typeof Effort>;

export const DEFAULT_MODEL = 'claude-opus-5-5';

export const Config = z.object({
  url: z.url(),
  tasks: z.array(z.string().min(1)).min(1),
  personas: z.array(z.string()).min(1).default(['rush']),
  runs: z.number().int().positive().default(1),
  allowedOrigins: z.array(z.string()).default([]),
  maxSteps: z.number().int().positive().default(40),
  maxCostUsd: z.number().positive().default(2),
  model: z.string().default(DEFAULT_MODEL),
  effort: Effort.default('medium'),
  slowLoadMs: z.number().positive().default(3000),
  outDir: z.string().default('runs'),
  seed: z.number().int().optional(),
  storageState: z.string().optional(),
  reset: z.string().optional(),
  open: z.boolean().default(true),
  bundle: z.boolean().default(false),
  allowSleep: z.boolean().default(false),
  /** Keep screenshots, step logs and traces after a session (default: delete them). */
  keepRawData: z.boolean().default(false),
  headless: z.boolean().default(true),
});
export type Config = z.infer<typeof Config>;
export type ConfigInput = z.input<typeof Config>;
