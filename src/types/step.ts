import { z } from 'zod';
import { Action } from './action.js';

/** The object one model request returns (PLAN.md A4 step 3). */
export const StepOutput = z.object({
  sees: z.string().describe('what you see on the screen right now'),
  expectation_met: z
    .enum(['yes', 'no', 'partly', 'first_step'])
    .describe('did the last action do what you expected? first_step on the first step'),
  thought: z.string().describe('what you are trying to do and why'),
  expectation: z.string().describe('what you expect to happen after this action'),
  action: Action,
  notes: z.string().describe('your short running notes; they replace the previous notes'),
  unknown_terms: z
    .array(z.string())
    .describe('words or labels on screen you do not understand; empty if none'),
});
export type StepOutput = z.infer<typeof StepOutput>;
