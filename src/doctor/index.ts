import { detectChip, osName, type SystemFacts } from './facts.js';

export * from './facts.js';

export type CheckStatus = 'ok' | 'warn' | 'fail';

export interface Check {
  name: string;
  status: CheckStatus;
  detail: string;
}

export interface DoctorOptions {
  /** Optional extra checks, e.g. the Playwright browser, supplied by the caller. */
  browserInstalled?: boolean | null;
}

const MIN_NODE_MAJOR = 22;

export function runDoctor(facts: SystemFacts, opts: DoctorOptions = {}): Check[] {
  const checks: Check[] = [];
  const chip = detectChip(facts);

  checks.push({ name: 'OS', status: 'ok', detail: osName(facts.platform) });
  checks.push({ name: 'CPU architecture', status: 'ok', detail: facts.arch });
  if (chip) checks.push({ name: 'Chip', status: 'ok', detail: chip });

  const major = Number(/^v?(\d+)/.exec(facts.nodeVersion)?.[1] ?? 0);
  checks.push({
    name: 'Node',
    status: major >= MIN_NODE_MAJOR ? 'ok' : 'fail',
    detail:
      major >= MIN_NODE_MAJOR
        ? `${facts.nodeVersion} (${facts.arch})`
        : `${facts.nodeVersion}: Standin needs Node ${MIN_NODE_MAJOR} or newer`,
  });

  if (chip === 'Apple Silicon' && facts.arch === 'x64') {
    checks.push({
      name: 'Rosetta',
      status: 'warn',
      detail:
        'Node is an x64 build running under Rosetta on Apple Silicon. Install the arm64 build of Node for full speed.',
    });
  }

  if (opts.browserInstalled !== undefined && opts.browserInstalled !== null) {
    checks.push({
      name: 'Browser',
      status: opts.browserInstalled ? 'ok' : 'fail',
      detail: opts.browserInstalled
        ? 'Playwright Chromium is installed'
        : 'Playwright Chromium is missing. Run: pnpm exec playwright install chromium',
    });
  }

  const key = facts.env.ANTHROPIC_API_KEY;
  const hasKey = typeof key === 'string' && key.trim() !== '';
  checks.push({
    name: 'ANTHROPIC_API_KEY',
    status: hasKey ? 'ok' : 'fail',
    detail: hasKey ? 'set' : 'not set. Export ANTHROPIC_API_KEY before running personas.',
  });

  return checks;
}

const MARK: Record<CheckStatus, string> = { ok: 'ok  ', warn: 'warn', fail: 'FAIL' };

export function formatChecks(checks: Check[]): string {
  return checks.map((c) => `[${MARK[c.status]}] ${c.name}: ${c.detail}`).join('\n');
}
