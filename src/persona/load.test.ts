import { describe, expect, it } from 'vitest';
import { listPersonas, loadPersona, parsePersona, PersonaError } from './load.js';

describe('persona files', () => {
  it('loads all three starting personas', () => {
    expect(listPersonas()).toEqual(['asha', 'rush', 'signal']);
    const rush = loadPersona('rush');
    const asha = loadPersona('asha');
    const signal = loadPersona('signal');
    expect(rush.patienceSeconds).toBeLessThan(asha.patienceSeconds);
    expect(rush.screenshotScale).toBeLessThan(asha.screenshotScale);
    expect(asha.unknownConcepts.length).toBeGreaterThan(0);
    expect(signal.device.isMobile).toBe(true);
    expect(signal.device.viewport.width).toBe(375);
    expect(signal.throttle.network).not.toBeNull();
  });

  it('names the problem in an invalid file', () => {
    expect(() => parsePersona('name: x\n', 'bad.yaml')).toThrow(PersonaError);
    expect(() => parsePersona(': : :', 'bad.yaml')).toThrow(/bad.yaml/);
  });

  it('lists the available personas for an unknown name', () => {
    expect(() => loadPersona('nobody')).toThrow(/Available: asha, rush, signal/);
  });
});
