import { describe, expect, it } from 'vitest';
import { buildStepPrompt, buildSystemPrompt, describeChange } from './context.js';
import { render } from './prompts.js';
import { samplePersona } from '../../test/support/samples.js';

describe('prompts', () => {
  const input = { persona: samplePersona(), task: 'Sign up', shotWidth: 640, shotHeight: 400 };

  it('two builds of the system prompt are byte-identical', () => {
    const a = buildSystemPrompt(input);
    const b = buildSystemPrompt({ ...input, persona: samplePersona() });
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
    expect(a).toContain('Sign up');
    expect(a).not.toMatch(/\{\{/);
  });

  it('contains nothing volatile', () => {
    const a = buildSystemPrompt(input);
    expect(a).not.toMatch(/\d{4}-\d{2}-\d{2}T/); // no timestamps
    expect(a).not.toContain('localhost'); // no URLs
  });

  it('lists unknown concepts only when the persona has them', () => {
    expect(buildSystemPrompt(input)).not.toContain('Things you do not know');
    const asha = buildSystemPrompt({
      ...input,
      persona: samplePersona({ unknownConcepts: ['tenant', 'provision'] }),
    });
    expect(asha).toContain('tenant, provision');
  });

  it('step prompt carries notes, last expectation and change report', () => {
    const s = buildStepPrompt({
      step: 3,
      notes: 'email a@b.co',
      lastAction: { type: 'click', x: 1, y: 2, target: 'the blue button' },
      lastExpectation: 'a form appears',
      change: {
        kind: 'none',
        navigated: false,
        urlBefore: 'http://localhost/a',
        urlAfter: 'http://localhost/a',
        networkRequests: 0,
        domMutations: 0,
        focusChanged: false,
        inputChanged: false,
        settleMs: 500,
      },
      patience: 'restless',
      closeRead: false,
    });
    expect(s).toContain('email a@b.co');
    expect(s).toContain('a form appears');
    expect(s).toContain('clicked the blue button');
    expect(s).toContain('nothing on the screen seemed to change');
    expect(s).toContain('restless');
    expect(s).not.toContain('localhost');
  });

  it('describes changes without harness detail', () => {
    expect(describeChange(null, null)).toBe('nothing yet');
  });

  it('render refuses missing variables', () => {
    expect(() => render('hi {{name}}', {})).toThrow(/missing/);
  });
});
