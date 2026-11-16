import { describe, expect, it } from 'vitest';
import { runSeed, varyTraits } from './traits.js';
import { samplePersona } from '../../test/support/samples.js';

describe('trait variation', () => {
  const p = samplePersona({ patienceSeconds: 100, readingWpm: 200 });

  it('the same seed gives the same traits', () => {
    expect(varyTraits(p, 42)).toEqual(varyTraits(p, 42));
  });

  it('different seeds vary, within 20%', () => {
    const seen = new Set<number>();
    for (let s = 0; s < 200; s++) {
      const t = varyTraits(p, s);
      expect(t.patienceSeconds).toBeGreaterThanOrEqual(80);
      expect(t.patienceSeconds).toBeLessThanOrEqual(120);
      expect(t.readingWpm).toBeGreaterThanOrEqual(160);
      expect(t.readingWpm).toBeLessThanOrEqual(240);
      seen.add(t.patienceSeconds);
    }
    expect(seen.size).toBeGreaterThan(50);
  });

  it('run seeds are stable and distinct', () => {
    expect(runSeed(1, 'rush', 1)).toBe(runSeed(1, 'rush', 1));
    expect(runSeed(1, 'rush', 1)).not.toBe(runSeed(1, 'rush', 2));
    expect(runSeed(1, 'rush', 1)).not.toBe(runSeed(1, 'asha', 1));
  });
});
