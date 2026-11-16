import { describe, expect, it } from 'vitest';
import { DefectManifest, loadManifest, pathMatches } from './manifest.js';
import { DEFECT_IDS } from './defectIds.js';

describe('defect manifest', () => {
  it('validates and covers every defect', () => {
    const m = loadManifest();
    expect(m.map((d) => d.id).sort()).toEqual([...DEFECT_IDS].sort());
  });
  it('rejects unknown signals', () => {
    const bad = [{ ...loadManifest()[0], signals: ['vibes'] }];
    expect(DefectManifest.safeParse(bad).success).toBe(false);
  });
  it('matches path patterns', () => {
    expect(pathMatches('/projects/:id', '/projects/3')).toBe(true);
    expect(pathMatches('/projects/:id', '/projects/3/invite')).toBe(false);
    expect(pathMatches('/', '/')).toBe(true);
  });
});
