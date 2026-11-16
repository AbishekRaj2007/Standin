import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'prompts');
const cache = new Map<string, string>();

export function loadPrompt(name: 'system' | 'step' | 'writeup' | 'click'): string {
  let text = cache.get(name);
  if (text === undefined) {
    text = readFileSync(path.join(DIR, `${name}.md`), 'utf8').replace(/\r\n/g, '\n');
    cache.set(name, text);
  }
  return text;
}

/** Replaces {{name}} placeholders. A missing value is an error, never a blank. */
export function render(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_m, key: string) => {
    if (!(key in vars)) throw new Error(`prompt variable "${key}" is missing`);
    return String(vars[key]);
  });
}
