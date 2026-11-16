import { describe, expect, it } from 'vitest';
import { detectAll } from './index.js';
import { recording, recordingNames } from '../../test/support/recordings.js';

describe('5.11 detectAll', () => {
  it('sorts by step and marks harness and persona agreement', async () => {
    const s = detectAll(await recording('dead-button-rush'));
    expect(s.map((x) => x.step)).toEqual([...s.map((x) => x.step)].sort((a, b) => a - b));
    const step9 = s.filter((x) => x.step === 9);
    expect(step9.map((x) => x.type).sort()).toEqual([
      'dead_click',
      'expectation_mismatch',
      'repeat_click',
    ]);
    expect(step9.every((x) => x.agreement)).toBe(true);
    const gaveUp = s.find((x) => x.type === 'gave_up')!;
    expect(gaveUp.agreement).toBe(false);
  });

  it('finds nothing on the clean recordings', async () => {
    expect(detectAll(await recording('clean-rush'))).toEqual([]);
    expect(detectAll(await recording('clean-signal'))).toEqual([]);
  });

  it('runs on every recording', async () => {
    for (const n of recordingNames())
      expect(Array.isArray(detectAll(await recording(n)))).toBe(true);
  });
});
