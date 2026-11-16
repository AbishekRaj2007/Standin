import { describe, expect, it } from 'vitest';
import { Action, Config, Event, Finding, Measurements, Persona, StepOutput } from './index.js';
import {
  sampleEnd,
  sampleFinding,
  sampleMeasurements,
  samplePersona,
  sampleStart,
  sampleStep,
  sampleStepOutput,
} from '../../test/support/samples.js';

describe('Action', () => {
  it('accepts every action type', () => {
    const valid = [
      { type: 'click', x: 1, y: 2, target: 'button' },
      { type: 'type', text: 'hi', submit: false },
      { type: 'scroll', direction: 'down', amount: 3 },
      { type: 'back' },
      { type: 'wait', seconds: 2 },
      { type: 'read_closely', region: { x: 0, y: 0, width: 10, height: 10 } },
      { type: 'give_up', reason: 'lost' },
      { type: 'done', summary: 'ok' },
    ];
    for (const a of valid) expect(Action.parse(a)).toEqual(a);
  });
  it('rejects unknown actions such as URL entry', () => {
    expect(Action.safeParse({ type: 'goto', url: 'http://x' }).success).toBe(false);
    expect(Action.safeParse({ type: 'click', x: 'a', y: 1, target: 'b' }).success).toBe(false);
  });
});

describe('StepOutput', () => {
  it('parses a valid step', () => {
    expect(StepOutput.parse(sampleStepOutput())).toBeTruthy();
  });
  it('rejects a missing action', () => {
    const { action: _a, ...rest } = sampleStepOutput();
    expect(StepOutput.safeParse(rest).success).toBe(false);
  });
});

describe('Measurements', () => {
  it('parses valid', () => expect(Measurements.parse(sampleMeasurements())).toBeTruthy());
  it('rejects invalid', () =>
    expect(Measurements.safeParse({ ...sampleMeasurements(), consoleErrors: 'x' }).success).toBe(
      false,
    ));
});

describe('Event', () => {
  it('parses start, step and end', () => {
    for (const e of [sampleStart(), sampleStep(1), sampleEnd()])
      expect(Event.parse(e)).toBeTruthy();
  });
  it('rejects an unknown kind', () => {
    expect(Event.safeParse({ kind: 'nope' }).success).toBe(false);
  });
});

describe('Persona', () => {
  it('parses valid', () => expect(Persona.parse(samplePersona())).toBeTruthy());
  it('rejects a scale above 1', () =>
    expect(Persona.safeParse({ ...samplePersona(), screenshotScale: 2 }).success).toBe(false));
});

describe('Config', () => {
  it('fills defaults', () => {
    const c = Config.parse({ url: 'http://localhost:4100', tasks: ['Sign up'] });
    expect(c.maxSteps).toBe(40);
    expect(c.model).toBe('claude-opus-5-5');
    expect(c.effort).toBe('medium');
  });
  it('rejects a bad url', () =>
    expect(Config.safeParse({ url: 'not a url', tasks: ['x'] }).success).toBe(false));
});

describe('Finding', () => {
  it('parses valid', () => expect(Finding.parse(sampleFinding())).toBeTruthy());
  it('requires simulated: true', () =>
    expect(Finding.safeParse({ ...sampleFinding(), simulated: false }).success).toBe(false));
});
