import { z } from 'zod';

/** Harness-only facts. Never shown to the persona (CLAUDE.md rule 1). */
export const ElementInfo = z.object({
  tag: z.string(),
  role: z.string().nullable(),
  text: z.string(),
  width: z.number(),
  height: z.number(),
  selector: z.string().optional(),
});
export type ElementInfo = z.infer<typeof ElementInfo>;

/**
 * `focus`: the cursor moved into a text field. `input`: typed text landed in a
 * field (value changes are not DOM mutations).
 */
export const ChangeKind = z.enum(['navigation', 'network', 'dom', 'input', 'focus', 'none']);
export type ChangeKind = z.infer<typeof ChangeKind>;

export const ChangeReport = z.object({
  kind: ChangeKind,
  navigated: z.boolean(),
  urlBefore: z.string(),
  urlAfter: z.string(),
  networkRequests: z.number().int().nonnegative(),
  domMutations: z.number().int().nonnegative(),
  focusChanged: z.boolean().default(false),
  inputChanged: z.boolean().default(false),
  settleMs: z.number().nonnegative(),
});
export type ChangeReport = z.infer<typeof ChangeReport>;

export const FailedRequest = z.object({
  url: z.string(),
  method: z.string(),
  status: z.number().int().nullable(),
  error: z.string().nullable(),
});
export type FailedRequest = z.infer<typeof FailedRequest>;

export const SlowResponse = z.object({ url: z.string(), ms: z.number().nonnegative() });

export const Measurements = z.object({
  url: z.string(),
  title: z.string(),
  viewport: z.object({ width: z.number(), height: z.number() }),
  isMobile: z.boolean(),
  sinceSettledMs: z.number().nonnegative(),
  consoleErrors: z.array(z.string()),
  failedRequests: z.array(FailedRequest),
  slowResponses: z.array(SlowResponse),
  blockedRequests: z.array(z.string()),
  visibleErrorTexts: z.array(z.string()),
  element: ElementInfo.nullable(),
  formSubmit: z.boolean(),
  /** After a submit, the same form is on screen again (silent failure candidate). */
  sameFormAfter: z.boolean().default(false),
  change: ChangeReport.nullable(),
  regionWordCount: z.number().int().nonnegative().nullable(),
  loadMs: z.number().nonnegative().nullable(),
});
export type Measurements = z.infer<typeof Measurements>;
