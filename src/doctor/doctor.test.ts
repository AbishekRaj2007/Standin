import { describe, expect, it } from 'vitest';
import { formatChecks, runDoctor, type SystemFacts } from './index.js';

const SECRET = 'sk-ant-secret-value-123';

function facts(over: Partial<SystemFacts>): SystemFacts {
  return {
    platform: 'linux',
    arch: 'x64',
    cpuModel: 'AMD Ryzen',
    nodeVersion: 'v22.11.0',
    env: {},
    ...over,
  };
}

const machines: Record<string, Partial<SystemFacts>> = {
  'Apple Silicon Mac': { platform: 'darwin', arch: 'arm64', cpuModel: 'Apple M3 Pro' },
  'Intel Mac': { platform: 'darwin', arch: 'x64', cpuModel: 'Intel(R) Core(TM) i7-9750H' },
  Linux: { platform: 'linux', arch: 'x64', cpuModel: 'AMD EPYC' },
  Windows: { platform: 'win32', arch: 'x64', cpuModel: 'Intel(R) Xeon(R)' },
};

describe('doctor', () => {
  for (const [name, f] of Object.entries(machines)) {
    for (const withKey of [true, false]) {
      it(`${name}, key ${withKey ? 'set' : 'missing'}`, () => {
        const checks = runDoctor(
          facts({ ...f, env: withKey ? { ANTHROPIC_API_KEY: SECRET } : {} }),
        );
        const out = formatChecks(checks);
        expect(out).not.toContain(SECRET);
        const key = checks.find((c) => c.name === 'ANTHROPIC_API_KEY');
        expect(key?.status).toBe(withKey ? 'ok' : 'fail');
        expect(checks.some((c) => c.name === 'Rosetta')).toBe(false);
        const chip = checks.find((c) => c.name === 'Chip')?.detail;
        if (name === 'Apple Silicon Mac') expect(chip).toBe('Apple Silicon');
        else if (name === 'Intel Mac') expect(chip).toBe('Intel');
        else expect(chip).toBeUndefined();
        expect(checks[0]?.detail).toBe(
          {
            'Apple Silicon Mac': 'macOS',
            'Intel Mac': 'macOS',
            Linux: 'Linux',
            Windows: 'Windows',
          }[name],
        );
      });
    }
  }

  it('warns about Rosetta on Apple Silicon with x64 Node', () => {
    const checks = runDoctor(facts({ platform: 'darwin', arch: 'x64', cpuModel: 'Apple M1' }));
    const r = checks.find((c) => c.name === 'Rosetta');
    expect(r?.status).toBe('warn');
    expect(r?.detail).toMatch(/arm64/);
  });

  it('fails on old Node', () => {
    expect(
      runDoctor(facts({ nodeVersion: 'v20.1.0' })).find((c) => c.name === 'Node')?.status,
    ).toBe('fail');
  });

  it('reports a missing browser when asked', () => {
    const checks = runDoctor(facts({}), { browserInstalled: false });
    expect(checks.find((c) => c.name === 'Browser')?.status).toBe('fail');
  });
});

describe('credentials without ANTHROPIC_API_KEY', () => {
  it('accepts an ant login profile and says so, without printing anything secret', () => {
    const checks = runDoctor({ ...facts({}), anthropicProfile: true });
    const key = checks.find((c) => c.name === 'ANTHROPIC_API_KEY');
    expect(key?.status).toBe('ok');
    expect(key?.detail).toMatch(/ant auth login/);
  });
});
