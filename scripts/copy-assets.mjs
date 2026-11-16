// Copies non-TypeScript assets (prompts, viewer files) next to the compiled output.
import { cpSync, existsSync } from 'node:fs';

for (const [from, to] of [
  ['src/agent/prompts', 'dist/agent/prompts'],
  ['src/viewer/assets', 'dist/viewer/assets'],
]) {
  if (existsSync(from)) cpSync(from, to, { recursive: true });
}
