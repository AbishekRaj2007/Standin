import { describe, expect, it } from 'vitest';
import { apiKeyProblem, capMessage, reachProblem, targetProblem } from './guards.js';

const oneLine = (s: string | null) => expect(s).not.toMatch(/\n/);

describe('9.3 guard rails', () => {
  it('a non-localhost URL off the allowlist says how to allow it', () => {
    const m = targetProblem('https://staging.example.com/app', []);
    expect(m).toMatch(/staging\.example\.com is not localhost and not on the allowlist/);
    expect(m).toMatch(/--allow staging\.example\.com/);
    oneLine(m);
    expect(targetProblem('https://staging.example.com/app', ['staging.example.com'])).toBeNull();
    expect(targetProblem('http://localhost:3000', [])).toBeNull();
    expect(targetProblem('not a url', [])).toMatch(/is not a URL/);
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
