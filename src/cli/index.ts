import { Command } from 'commander';
import { currentFacts, formatChecks, runDoctor } from '../doctor/index.js';
import { Effort } from '../types/index.js';
import { consoleIo } from './confirm.js';
import { runCommand, RUN_DEFAULTS } from './runCommand.js';
import { reportCommand } from './reportCommand.js';
import { buildViewer } from '../viewer/build.js';
import { openReport } from './open.js';

const num = (v: string) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`not a positive number: ${v}`);
  return n;
};
const list = (v: string, prev: string[] = []) => [...prev, ...v.split(',').map((s) => s.trim())];

export function buildProgram(): Command {
  const program = new Command();
  program
    .name('standin')
    .description(
      'Send AI personas through a web app in a real browser and report where they got stuck.',
    );

  program
    .command('run')
    .description('run personas against a web app (calls the Claude API and costs money)')
    .requiredOption('--url <url>', 'the app to test')
    .requiredOption('--task <task>', 'what the persona should try to do')
    .option('--persona <names>', 'persona names or YAML paths, comma-separated', list)
    .option('--runs <n>', 'runs per persona', num, RUN_DEFAULTS.runs)
    .option('--seed <n>', 'seed for trait variation', (v) => Number.parseInt(v, 10))
    .option('--max-steps <n>', 'step cap per run', num, RUN_DEFAULTS.maxSteps)
    .option('--max-cost <usd>', 'cost cap per run in USD', num, RUN_DEFAULTS.maxCost)
    .option('--model <id>', 'Claude model', RUN_DEFAULTS.model)
    .option('--effort <level>', 'low, medium, high, xhigh or max', RUN_DEFAULTS.effort)
    .option('--allow <origins>', 'extra allowed origins or hosts, comma-separated', list, [])
    .option('--out <dir>', 'run output directory', RUN_DEFAULTS.outDir)
    .option('--headed', 'show the browser window')
    .option('--allow-sleep', 'do not keep a Mac awake during the run')
    .option('--slow-load-ms <ms>', 'slow-load threshold for findings', num)
    .option('--no-writeups', 'skip the one Claude call that writes up findings')
    .option('--bundle', 'inline screenshots so report.html is one shareable file')
    .option('--no-open', 'do not open the report when the session ends')
    .option('-y, --yes', 'skip the cost confirmation')
    .action(async (o) => {
      const r = await runCommand(
        {
          url: o.url,
          task: o.task,
          personas: o.persona?.length ? o.persona : [RUN_DEFAULTS.persona],
          runs: o.runs,
          seed: o.seed,
          maxSteps: o.maxSteps,
          maxCost: o.maxCost,
          model: o.model,
          effort: Effort.parse(o.effort),
          outDir: o.out,
          allowedOrigins: o.allow,
          yes: Boolean(o.yes),
          headless: !o.headed,
          allowSleep: Boolean(o.allowSleep),
          writeUps: o.writeups !== false,
          ...(o.slowLoadMs ? { slowLoadMs: o.slowLoadMs } : {}),
          viewer: { bundle: Boolean(o.bundle), open: o.open !== false },
        },
        consoleIo,
      );
      if (!r) process.exitCode = 1;
    });

  program
    .command('report <session-dir>')
    .description('rebuild signals and the report from a session directory, with no browser')
    .option('--slow-load-ms <ms>', 'slow-load threshold', num)
    .option('--bundle', 'inline screenshots so report.html is one shareable file')
    .option('--open', 'open the report when done')
    .action(async (dir: string, o) => {
      let html = '';
      await reportCommand(
        dir,
        {
          ...(o.slowLoadMs ? { slowLoadMs: o.slowLoadMs } : {}),
          buildViewer: async (d, report) =>
            (html = await buildViewer(d, report, {
              bundle: Boolean(o.bundle),
              ...(o.slowLoadMs ? { slowLoadMs: o.slowLoadMs } : {}),
            })),
        },
        consoleIo,
      );
      if (o.open && html) openReport(html);
    });

  program
    .command('score')
    .description('score Standin against the zoo (calls the Claude API; the most expensive command)')
    .option('--dry-run', 'print the plan and estimated cost, then exit')
    .option('--rows <ids>', 'matrix rows, comma-separated', list)
    .option('--persona <names>', 'personas, comma-separated', list)
    .option('--runs <n>', 'runs per persona per row', num)
    .option('--model <id>', 'Claude model')
    .option('--cost-per-run <usd>', 'measured cost of one run, for the estimate', num)
    .option('--no-writeups', 'skip finding write-ups')
    .option('--allow-sleep', 'do not keep a Mac awake')
    .option('-y, --yes', 'skip the cost confirmation')
    .action(async (o) => {
      // The zoo is a fixture of the source checkout, not part of the package.
      const modPath = '../../fixtures/zoo/score.js';
      let mod: {
        SCORE_DEFAULTS: Record<string, unknown>;
        runScore: (o: Record<string, unknown>) => Promise<string | null>;
      };
      try {
        mod = (await import(modPath)) as typeof mod;
      } catch {
        console.error('standin score needs a source checkout with fixtures/zoo (use pnpm score).');
        process.exitCode = 1;
        return;
      }
      await mod.runScore({
        ...mod.SCORE_DEFAULTS,
        ...(o.rows ? { rows: o.rows } : {}),
        ...(o.persona ? { personas: o.persona } : {}),
        ...(o.runs ? { runs: o.runs } : {}),
        ...(o.model ? { model: o.model } : {}),
        ...(o.costPerRun ? { costPerRun: o.costPerRun } : {}),
        dryRun: Boolean(o.dryRun),
        yes: Boolean(o.yes),
        writeUps: o.writeups !== false,
        allowSleep: Boolean(o.allowSleep),
      });
    });

  program
    .command('doctor')
    .description('check platform, Node, browser and API key')
    .action(() => {
      const checks = runDoctor(currentFacts());
      console.log(formatChecks(checks));
      if (checks.some((c) => c.status === 'fail')) process.exitCode = 1;
    });

  return program;
}
