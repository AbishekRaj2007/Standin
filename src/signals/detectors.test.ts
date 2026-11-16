import { describe, expect, it } from 'vitest';
import { recording } from '../../test/support/recordings.js';
import { detectDeadClick } from './deadClick.js';
import { detectRepeatClick } from './repeatClick.js';
import { detectBacktrack, detectLoop } from './navigation.js';
import { slowLoadDetector } from './slowLoad.js';
import { detectErrors } from './errors.js';
import { detectSmallTapTarget } from './tapTarget.js';
import { detectCloseReads } from './closeReads.js';
import { detectExpectationMismatch, detectUnknownTerms } from './persona.js';
import { detectGaveUp } from './gaveUp.js';
import type { Detector } from './types.js';

async function run(d: Detector, name: string) {
  return d(await recording(name));
}

describe('5.3 dead click', () => {
  it('fires on dead-button, not on clean', async () => {
    const s = await run(detectDeadClick, 'dead-button-rush');
    expect(s.length).toBe(3);
    expect(s.every((x) => x.page === '/signup' && x.target === 'Create account')).toBe(true);
    expect(await run(detectDeadClick, 'clean-rush')).toEqual([]);
    expect(await run(detectDeadClick, 'clean-signal')).toEqual([]);
  });
});

describe('5.4 repeat click', () => {
  it('fires on dead-button, not on clean', async () => {
    const s = await run(detectRepeatClick, 'dead-button-rush');
    expect(s.map((x) => x.step)).toEqual([9, 10]);
    expect(await run(detectRepeatClick, 'clean-rush')).toEqual([]);
  });
});

describe('5.5 backtrack and loop', () => {
  it('backtrack fires on misleading-link, not on clean', async () => {
    const s = await run(detectBacktrack, 'misleading-link-asha');
    expect(s.length).toBeGreaterThanOrEqual(2);
    expect(s[0]!.page).toBe('/pricing');
    expect(await run(detectBacktrack, 'clean-rush')).toEqual([]);
  });
  it('loop fires on misleading-link, not on clean', async () => {
    const s = await run(detectLoop, 'misleading-link-asha');
    expect(s).toHaveLength(1);
    expect(s[0]!.target).toMatch(/\/dashboard > \/pricing|\/pricing > \/dashboard/);
    expect(await run(detectLoop, 'clean-rush')).toEqual([]);
  });
});

describe('5.6 slow load', () => {
  it('fires on slow-endpoint at the default 3 s, not on clean', async () => {
    const s = await run(slowLoadDetector(), 'slow-endpoint-signal');
    expect(s).toHaveLength(1);
    expect(s[0]!.page).toBe('/projects/new');
    expect(await run(slowLoadDetector(), 'clean-signal')).toEqual([]);
  });
  it('takes its threshold from config', async () => {
    expect(await run(slowLoadDetector(10_000), 'slow-endpoint-signal')).toEqual([]);
  });
});

describe('5.7 errors', () => {
  it('fires on silent-form-error, not on clean', async () => {
    const s = await run(detectErrors, 'silent-form-error-rush');
    expect(s.length).toBeGreaterThanOrEqual(1);
    expect(s[0]!.evidence).toMatch(/silent failure/);
    expect(await run(detectErrors, 'clean-rush')).toEqual([]);
  });
});

describe('5.8 small tap target', () => {
  it('fires for Signal on tiny-tap-target, not for desktop personas', async () => {
    const s = await run(detectSmallTapTarget, 'tiny-tap-target-signal');
    expect(s).toHaveLength(1);
    expect(s[0]!.page).toBe('/');
    expect(await run(detectSmallTapTarget, 'tiny-tap-target-rush')).toEqual([]);
    expect(await run(detectSmallTapTarget, 'clean-signal')).toEqual([]);
  });
});

describe('5.9 close reads', () => {
  it('fires on three reads of one page, not on one', async () => {
    const s = await run(detectCloseReads, 'jargon-label-asha');
    expect(s).toHaveLength(1);
    expect(s[0]!.page).toBe('/dashboard');
    expect(await run(detectCloseReads, 'below-fold-rush')).toEqual([]);
  });
});

describe('5.10 persona-reported signals', () => {
  it('expectation mismatch is attributed to the step that failed', async () => {
    const s = await run(detectExpectationMismatch, 'dead-button-rush');
    expect(s.map((x) => x.step)).toEqual([8, 9, 10]);
    expect(s[0]!.quote).toMatch(/nothing happened/);
    expect(await run(detectExpectationMismatch, 'clean-rush')).toEqual([]);
  });
  it('unknown terms', async () => {
    const s = await run(detectUnknownTerms, 'jargon-label-asha');
    expect(s.map((x) => x.target)).toContain('tenant');
    expect(await run(detectUnknownTerms, 'clean-rush')).toEqual([]);
  });
  it('gave up', async () => {
    expect(await run(detectGaveUp, 'jargon-label-asha')).toHaveLength(1);
    expect(await run(detectGaveUp, 'clean-signal')).toEqual([]);
  });
});
