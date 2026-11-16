// pnpm score [--dry-run] [--rows a,b] [--persona a,b] [--runs n] [--model id] [--cost-per-run usd] [--yes]
import { runScore, SCORE_DEFAULTS } from './score.js';

const a = process.argv.slice(2);
const val = (flag: string) => (a.includes(flag) ? a[a.indexOf(flag) + 1] : undefined);
const costPerRun = val('--cost-per-run');
await runScore({
  ...SCORE_DEFAULTS,
  rows: val('--rows')?.split(','),
  personas: val('--persona')?.split(',') ?? SCORE_DEFAULTS.personas,
  runs: Number(val('--runs') ?? SCORE_DEFAULTS.runs),
  model: val('--model') ?? SCORE_DEFAULTS.model,
  ...(costPerRun ? { costPerRun: Number(costPerRun) } : {}),
  dryRun: a.includes('--dry-run'),
  yes: a.includes('--yes'),
  writeUps: !a.includes('--no-writeups'),
  allowSleep: a.includes('--allow-sleep'),
});
