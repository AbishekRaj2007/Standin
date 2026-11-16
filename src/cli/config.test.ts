import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ConfigError, findConfig, loadConfigFile, mergeConfig } from './config.js';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'standin-config-'));
});
afterEach(async () => rm(dir, { recursive: true, force: true }));

describe('9.1 config', () => {
  it('flags override the file; defaults fill the rest', () => {
    const c = mergeConfig(
      {
        url: 'http://localhost:3000',
        tasks: ['Sign up'],
        personas: ['asha'],
        runs: 3,
        maxSteps: 20,
      },
      { runs: 1, model: 'claude-haiku-5-5', maxSteps: undefined },
    );
    expect(c.url).toBe('http://localhost:3000');
    expect(c.personas).toEqual(['asha']);
    expect(c.runs).toBe(1);
    expect(c.maxSteps).toBe(20);
    expect(c.model).toBe('claude-haiku-5-5');
    expect(c.maxCostUsd).toBe(2);
    expect(c.allowedOrigins).toEqual([]);
  });

  it('flags alone are enough', () => {
    const c = mergeConfig({}, { url: 'http://localhost:4100', tasks: ['x'] });
    expect(c.model).toBe('claude-opus-5-5');
  });

  it('explains what is missing', () => {
    expect(() => mergeConfig({}, { tasks: ['x'] })).toThrow(/No app URL/);
    expect(() => mergeConfig({ url: 'http://localhost:1' }, {})).toThrow(/No task/);
    expect(() => mergeConfig({ url: 'http://localhost:1', tasks: ['x'], runs: -1 }, {})).toThrow(
      ConfigError,
    );
  });

  it('finds and loads .mjs and .json config files', async () => {
    expect(findConfig(dir)).toBeNull();
    await writeFile(
      path.join(dir, 'standin.config.mjs'),
      "export default { url: 'http://localhost:9', tasks: ['Buy'], allowedOrigins: ['staging.example.com'] };",
    );
    const f = findConfig(dir)!;
    expect(path.basename(f)).toBe('standin.config.mjs');
    expect((await loadConfigFile(f)).allowedOrigins).toEqual(['staging.example.com']);
    await writeFile(path.join(dir, 'other.json'), '{"url":"http://localhost:1","tasks":["a"]}');
    expect((await loadConfigFile(findConfig(dir, 'other.json')!)).tasks).toEqual(['a']);
    expect(() => findConfig(dir, 'missing.ts')).toThrow(/not found/);
  });
});
