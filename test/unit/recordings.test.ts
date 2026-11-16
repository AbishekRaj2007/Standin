import { describe, expect, it } from 'vitest';
import { recording, recordingNames } from '../support/recordings.js';

describe('recordings', () => {
  it('every recording loads through readEvents', async () => {
    const names = recordingNames();
    expect(names.length).toBeGreaterThanOrEqual(10);
    for (const n of names) {
      const ev = await recording(n);
      expect(ev[0]?.kind).toBe('start');
      expect(ev.at(-1)?.kind).toBe('end');
    }
  });
});
