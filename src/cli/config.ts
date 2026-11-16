import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Config, type ConfigInput } from '../types/index.js';

export const CONFIG_FILES = [
  'standin.config.ts',
  'standin.config.mts',
  'standin.config.mjs',
  'standin.config.js',
  'standin.config.json',
];

/** Typed helper for standin.config.ts. */
export function defineConfig(c: Partial<ConfigInput>): Partial<ConfigInput> {
  return c;
}

export class ConfigError extends Error {
  override name = 'ConfigError';
}

export function findConfig(cwd: string, explicit?: string): string | null {
  if (explicit) {
    const p = path.resolve(cwd, explicit);
    if (!existsSync(p)) throw new ConfigError(`Config file not found: ${explicit}`);
    return p;
  }
  for (const f of CONFIG_FILES) {
    const p = path.join(cwd, f);
    if (existsSync(p)) return p;
  }
  return null;
}

export async function loadConfigFile(file: string): Promise<Partial<ConfigInput>> {
  try {
    if (file.endsWith('.json')) {
      const { readFile } = await import('node:fs/promises');
      return JSON.parse(await readFile(file, 'utf8')) as Partial<ConfigInput>;
    }
    const mod = (await import(
      /* webpackIgnore: true */ /* turbopackIgnore: true */ pathToFileURL(file).href
    )) as { default?: Partial<ConfigInput> };
    if (!mod.default) throw new Error('it has no default export');
    return mod.default;
  } catch (err) {
    const hint = file.endsWith('ts')
      ? ' (a .ts config needs Node 22.18+ type stripping or tsx; standin.config.mjs also works)'
      : '';
    throw new ConfigError(
      `Could not load ${path.basename(file)}: ${(err as Error).message}${hint}`,
    );
  }
}

/** Flags override the file; anything left unset gets the schema default (PLAN.md 9.1). */
export function mergeConfig(file: Partial<ConfigInput>, flags: Partial<ConfigInput>): Config {
  const defined = Object.fromEntries(
    Object.entries(flags).filter(([, v]) => v !== undefined),
  ) as Partial<ConfigInput>;
  const merged = { ...file, ...defined };
  const r = Config.safeParse(merged);
  if (!r.success) {
    const i = r.error.issues[0]!;
    const where = i.path.join('.') || '(root)';
    if (where === 'url')
      throw new ConfigError('No app URL. Pass --url or set url in standin.config.');
    if (where === 'tasks')
      throw new ConfigError('No task. Pass --task or set tasks in standin.config.');
    throw new ConfigError(`Invalid config at ${where}: ${i.message}`);
  }
  return r.data;
}
