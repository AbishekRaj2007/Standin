import type { Persona } from '../types/index.js';

/**
 * The Phase 3 agent: a plain first-time visitor with no enforced limits beyond
 * the action set. Used to prove the loop before personas exist (PLAN.md Phase 3).
 */
export const PLAIN_VISITOR: Persona = {
  name: 'plain',
  displayName: 'a first-time visitor',
  description: 'An ordinary adult trying this website for the first time.',
  device: {
    name: 'desktop',
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    isMobile: false,
    hasTouch: false,
  },
  throttle: { cpuBenchTargetMs: null, network: null },
  patienceSeconds: 100_000,
  readingWpm: 250,
  screenshotScale: 1,
  notesCap: 1000,
  unknownConcepts: [],
  voice: 'Plain and practical.',
  waitPenalty: 1,
};
