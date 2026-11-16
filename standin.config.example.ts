// Copy to standin.config.ts (gitignored) and edit. Command-line flags override it.
import { defineConfig } from './src/index.js'; // from an installed package: 'standin'

export default defineConfig({
  url: 'http://localhost:4100',
  tasks: ['Sign up, create a project and invite a teammate (use teammate@example.com)'],
  personas: ['rush', 'asha', 'signal'],
  runs: 2,
  // Hosts other than localhost must be listed to be reachable at all.
  allowedOrigins: [],
  maxSteps: 40,
  maxCostUsd: 2,
  model: 'claude-opus-5-5',
  effort: 'medium',
  // Saved login from `standin login` (gitignored).
  // storageState: '.standin/auth.json',
  // Runs before every run so each starts from the same data.
  // reset: 'node -e "fetch(\'http://localhost:4100/__zoo/reset\', { method: \'POST\' })"',
});
