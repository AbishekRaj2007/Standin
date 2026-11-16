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
    expect(pathMatches('/projects/:id', '/projects/:id')).toBe(true);
  });
});

describe('8.1 scoring matrix', () => {
  it('validates: clean, each defect alone, and three combinations', async () => {
    const { loadMatrix, Matrix } = await import('./manifest.js');
    const rows = loadMatrix();
    expect(rows.filter((r) => r.defects.length === 0)).toHaveLength(1);
    const singles = rows.filter((r) => r.defects.length === 1).map((r) => r.defects[0]);
    expect([...singles].sort()).toEqual([...DEFECT_IDS].sort());
    expect(rows.filter((r) => r.defects.length > 1)).toHaveLength(3);
    expect(Matrix.safeParse([{ id: 'x', defects: ['nope'], task: 'signup' }]).success).toBe(false);
  });
});
