import { describe, expect, it } from 'vitest';
import {
  apiKeyProblem,
  capMessage,
  isRemoteTarget,
  reachProblem,
  targetProblem,
} from './guards.js';

const oneLine = (s: string | null) => expect(s).not.toMatch(/\n/);

describe('9.3 guard rails', () => {
  it('any http(s) address can be tested; other input is explained', () => {
    expect(targetProblem('https://gremlo.vercel.app/', [])).toBeNull();
    expect(targetProblem('http://localhost:3000', [])).toBeNull();
    expect(targetProblem('not a url', [])).toMatch(/is not a URL/);
    const m = targetProblem('file:///etc/passwd', []);
    expect(m).toMatch(/Only http and https/);
    oneLine(m);
    expect(isRemoteTarget('https://gremlo.vercel.app')).toBe(true);
    expect(isRemoteTarget('http://localhost:3000')).toBe(false);
  });

  it('a missing API key', () => {
    const m = apiKeyProblem({});
    expect(m).toMatch(/ANTHROPIC_API_KEY is not set/);
    oneLine(m);
    expect(apiKeyProblem({ ANTHROPIC_API_KEY: 'x' })).toBeNull();
    // What the SDK also accepts: an auth token or an `ant auth login` profile.
    expect(apiKeyProblem({ ANTHROPIC_AUTH_TOKEN: 'x' })).toBeNull();
    expect(apiKeyProblem({}, true)).toBeNull();
  });

  it('an unreachable URL', async () => {
    const refused = Object.assign(new TypeError('fetch failed'), {
      cause: { code: 'ECONNREFUSED' },
    });
    const m = await reachProblem('http://localhost:9', async () => {
      throw refused;
    });
    expect(m).toBe('Could not reach http://localhost:9 (connection refused). Is the app running?');
    expect(await reachProblem('http://localhost:9', async () => ({}))).toBeNull();
  });

  it('a hit cap', () => {
    const s = capMessage('step_cap', 'reached the step cap of 40');
    expect(s).toMatch(/--max-steps/);
    oneLine(s);
    expect(capMessage('cost_cap', 'reached the cost cap of $2.00')).toMatch(/--max-cost/);
    expect(capMessage('done', 'ok')).toBeNull();
  });
});
