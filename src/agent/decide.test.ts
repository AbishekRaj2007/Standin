import { describe, expect, it } from 'vitest';
import { decideStep, InvalidStepOutputError, validateStep } from './decide.js';
import { FakeStepModel } from './fakeModel.js';
import { sampleStepOutput } from '../../test/support/samples.js';

const ctx = { system: 'S', stepText: 'T', shot: { width: 640, height: 400 } };
const img = [{ png: Buffer.from('x') }];

describe('decideStep', () => {
  it('returns a validated step', async () => {
    const m = new FakeStepModel([sampleStepOutput()]);
    const d = await decideStep(m, ctx, img);
    expect(d.output.action.type).toBe('click');
    expect(d.retries).toBe(0);
    expect(m.requests[0]!.system).toBe('S');
  });

  it('retries once on invalid output, telling the model why', async () => {
    const m = new FakeStepModel([{ nope: true }, sampleStepOutput()]);
    const d = await decideStep(m, ctx, img);
    expect(d.retries).toBe(1);
    expect(m.requests[1]!.text).toMatch(/could not be used/);
    expect(m.requests[1]!.system).toBe('S');
    expect(d.usage.costUsd).toBeCloseTo(0.02);
  });

  it('throws after a second invalid output', async () => {
    const m = new FakeStepModel([{ nope: true }]);
    await expect(decideStep(m, ctx, img)).rejects.toBeInstanceOf(InvalidStepOutputError);
    expect(m.requests).toHaveLength(2);
  });

  it('rejects out-of-range values the JSON schema cannot express', () => {
    const off = sampleStepOutput({ action: { type: 'click', x: 900, y: 10, target: 'x' } });
    expect(validateStep(off, ctx.shot).ok).toBe(false);
    const scroll = sampleStepOutput({ action: { type: 'scroll', direction: 'down', amount: 50 } });
    expect(validateStep(scroll, ctx.shot).ok).toBe(false);
  });
});
