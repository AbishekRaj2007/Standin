import { z } from 'zod';

export const DeviceProfile = z.object({
  name: z.string(),
  viewport: z.object({ width: z.number().int().positive(), height: z.number().int().positive() }),
  deviceScaleFactor: z.number().positive().default(1),
  isMobile: z.boolean().default(false),
  hasTouch: z.boolean().default(false),
  userAgent: z.string().optional(),
});
export type DeviceProfile = z.infer<typeof DeviceProfile>;

export const NetworkProfile = z.object({
  latencyMs: z.number().nonnegative(),
  downloadKbps: z.number().positive(),
  uploadKbps: z.number().positive(),
});
export type NetworkProfile = z.infer<typeof NetworkProfile>;

export const ThrottleProfile = z.object({
  /** Target time for the zoo benchmark page; null means no CPU throttling. */
  cpuBenchTargetMs: z.number().positive().nullable().default(null),
  network: NetworkProfile.nullable().default(null),
});
export type ThrottleProfile = z.infer<typeof ThrottleProfile>;

export const Persona = z.object({
  name: z.string().regex(/^[a-z][a-z0-9-]*$/),
  displayName: z.string(),
  description: z.string(),
  device: DeviceProfile,
  throttle: ThrottleProfile,
  patienceSeconds: z.number().positive(),
  readingWpm: z.number().positive(),
  screenshotScale: z.number().gt(0).lte(1),
  notesCap: z.number().int().positive(),
  unknownConcepts: z.array(z.string()).default([]),
  voice: z.string(),
  /** Multiplier on real waiting time when charged to patience; >1 means waiting hurts more. */
  waitPenalty: z.number().positive().default(1),
});
export type Persona = z.infer<typeof Persona>;

/** Per-run traits after seeded variation (PLAN.md 4.8). */
export const Traits = z.object({
  patienceSeconds: z.number().positive(),
  readingWpm: z.number().positive(),
});
export type Traits = z.infer<typeof Traits>;
