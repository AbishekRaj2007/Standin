import type { Persona, Traits } from '../types/index.js';

/** mulberry32: small, fast, deterministic on every platform. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const MAX_VARIATION = 0.2;

/** Varies patience and reading speed by up to 20% per run (PLAN.md 4.8). */
export function varyTraits(persona: Persona, seed: number): Traits {
  const next = rng(seed);
  const vary = (v: number) => v * (1 + (next() * 2 - 1) * MAX_VARIATION);
  return {
    patienceSeconds: round(vary(persona.patienceSeconds)),
    readingWpm: round(vary(persona.readingWpm)),
  };
}

/** Per-run seed derived from a session seed, so run n is reproducible on its own. */
export function runSeed(sessionSeed: number, persona: string, n: number): number {
  let h = sessionSeed >>> 0;
  for (const c of `${persona}:${n}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
}

const round = (v: number) => Math.round(v * 10) / 10;
