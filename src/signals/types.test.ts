import { describe, expect, it } from 'vitest';
import { detectGaveUp } from './gaveUp.js';
import { recording } from '../../test/support/recordings.js';

describe('detector interface', () => {
  it('a trivial detector runs over a recording', async () => {
    const s = detectGaveUp(await recording('dead-button-rush'));
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ type: 'gave_up', page: '/signup' });
    expect(detectGaveUp(await recording('clean-rush'))).toEqual([]);
  });
});
