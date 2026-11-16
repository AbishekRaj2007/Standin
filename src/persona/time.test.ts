import { describe, expect, it } from 'vitest';
import { chargeSeconds, TIME } from './time.js';
import { samplePersona } from '../../test/support/samples.js';

const persona = samplePersona({ waitPenalty: 1 });
const traits = { patienceSeconds: 100, readingWpm: 200 };
const base = { realElapsedMs: 0, regionWordCount: null, traits, persona };

describe('time-cost model', () => {
  it('charges a fixed cost for a click, more on touch', () => {
    const a = { type: 'click', x: 1, y: 1, target: 'x' } as const;
    expect(chargeSeconds({ ...base, action: a })).toBe(TIME.glance + TIME.click);
    const phone = samplePersona({ device: { ...persona.device, hasTouch: true, isMobile: true } });
    expect(chargeSeconds({ ...base, persona: phone, action: a })).toBe(TIME.glance + TIME.tap);
  });

  it('charges typing by length', () => {
    const short = chargeSeconds({ ...base, action: { type: 'type', text: 'ab', submit: false } });
    const long = chargeSeconds({
      ...base,
      action: { type: 'type', text: 'abcdefghij', submit: false },
    });
    expect(long - short).toBeCloseTo(8 * TIME.perChar);
  });

  it('charges reading by word count and reading speed', () => {
    const region = { x: 0, y: 0, width: 1, height: 1 };
    const s = chargeSeconds({
      ...base,
      regionWordCount: 100,
      action: { type: 'read_closely', region },
    });
    expect(s).toBeCloseTo(TIME.readBase + 30); // 100 words at 200 wpm
  });

  it('charges waits by real elapsed time and the wait penalty', () => {
    const impatient = samplePersona({ waitPenalty: 2 });
    expect(
      chargeSeconds({ ...base, realElapsedMs: 3000, action: { type: 'wait', seconds: 3 } }),
    ).toBe(3);
    expect(
      chargeSeconds({
        ...base,
        persona: impatient,
        realElapsedMs: 3000,
        action: { type: 'wait', seconds: 3 },
      }),
    ).toBe(6);
  });

  it('charges a slow page load after a click as waiting', () => {
    const a = { type: 'click', x: 1, y: 1, target: 'x' } as const;
    const fast = chargeSeconds({ ...base, realElapsedMs: 600, action: a });
    const slow = chargeSeconds({ ...base, realElapsedMs: 8600, action: a });
    expect(slow - fast).toBeCloseTo(8);
  });

  it('scroll, back, give_up and done', () => {
    expect(
      chargeSeconds({ ...base, action: { type: 'scroll', direction: 'down', amount: 3 } }),
    ).toBe(2);
    expect(chargeSeconds({ ...base, action: { type: 'back' } })).toBe(2);
    expect(chargeSeconds({ ...base, action: { type: 'give_up', reason: 'x' } })).toBe(TIME.glance);
    expect(chargeSeconds({ ...base, action: { type: 'done', summary: 'x' } })).toBe(TIME.glance);
  });
});
