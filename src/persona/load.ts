import { readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { Persona } from '../types/index.js';
import { PLAIN_VISITOR } from './default.js';

/** personas/ at the package root, from src/persona or dist/persona. */
export const PERSONAS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../personas',
);

export class PersonaError extends Error {
  override name = 'PersonaError';
}

export function parsePersona(text: string, source: string): Persona {
  let raw: unknown;
  try {
    raw = parse(text);
  } catch (err) {
    throw new PersonaError(`${source}: not valid YAML (${(err as Error).message})`);
  }
  const r = Persona.safeParse(raw);
  if (!r.success) {
    const i = r.error.issues[0];
    throw new PersonaError(`${source}: ${i?.path.join('.') || '(root)'}: ${i?.message}`);
  }
  return r.data;
}

/** Load by name (from personas/) or by path to a YAML file. */
export function loadPersona(nameOrPath: string, dir = PERSONAS_DIR): Persona {
  // The Phase 3 agent without persona limits, kept as a baseline for comparison.
  if (nameOrPath === 'plain') return PLAIN_VISITOR;
  const file = /[\\/]|\.ya?ml$/.test(nameOrPath)
    ? nameOrPath
    : path.join(dir, `${nameOrPath}.yaml`);
  if (!existsSync(file)) {
    throw new PersonaError(
      `Unknown persona "${nameOrPath}". Available: ${listPersonas(dir).join(', ') || '(none)'}`,
    );
  }
  return parsePersona(readFileSync(file, 'utf8'), file);
}

export function listPersonas(dir = PERSONAS_DIR): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.yaml'))
    .map((f) => f.replace(/\.yaml$/, ''))
    .sort();
}
