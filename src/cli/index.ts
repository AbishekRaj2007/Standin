import { Command } from 'commander';
import { currentFacts, formatChecks, runDoctor } from '../doctor/index.js';
import { consoleIo } from './confirm.js';
import { runCommand, RUN_DEFAULTS } from './runCommand.js';
import { reportCommand } from './reportCommand.js';
import { buildViewer } from '../viewer/build.js';
import { exportReport, readReport } from '../report/index.js';
import { openReport } from './open.js';
import { findConfig, loadConfigFile, mergeConfig } from './config.js';
import { DEFAULT_AUTH_FILE, loginCommand } from './login.js';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

function packageVersion(): string {
  try {
    const pkg = createRequire(import.meta.url)('../../package.json') as { version: string };
    return pkg.version;
  } catch {
    return '0.0.0';
  }
}

function chromiumInstalled(): boolean {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
}

const num = (v: string) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`not a positive number: ${v}`);
  return n;
};
const list = (v: string, prev: string[] = []) => [...prev, ...v.split(',').map((s) => s.trim())];
const repeat = (v: string, prev: string[] = []) => [...prev, v];

export function buildProgram(): Command {
  const program = new Command();
  program
    .name('standin')
    .version(packageVersion())
    .description(
      'Send AI personas through a web app in a real browser and report where they got stuck.',
    );

  program
    .command('run')
    .description('run personas against a web app (calls the Claude API and costs money)')
    .option('--config <file>', 'config file (default: standin.config.* in this folder)')
    .option('--url <url>', 'the app to test')
    // Repeatable, never split: task text often contains commas.
    .option('--task <task>', 'what the persona should try to do (repeat for more tasks)', repeat)
    .option('--persona <names>', 'persona names or YAML paths, comma-separated', list)
    .option('--runs <n>', 'runs per persona', num)
    .option('--seed <n>', 'seed for trait variation', (v) => Number.parseInt(v, 10))
    .option('--max-steps <n>', 'step cap per run (default 40)', num)
    .option('--max-cost <usd>', 'cost cap per run in USD (default 2)', num)
    .option('--model <id>', `Claude model (default ${RUN_DEFAULTS.model})`)
    .option('--effort <level>', 'low, medium, high, xhigh or max (default medium)')
    .option('--allow <origins>', 'extra allowed origins or hosts, comma-separated', list)
    .option('--out <dir>', 'run output directory (default runs)')
    .option('--storage-state <file>', 'saved login from standin login')
    .option('--headed', 'show the browser window')
    .option('--allow-sleep', 'do not keep a Mac awake during the run')
    .option('--slow-load-ms <ms>', 'slow-load threshold for findings', num)
    .option('--no-writeups', 'skip the one Claude call that writes up findings')
    .option('--bundle', 'inline screenshots so report.html is one shareable file')
    .option('--no-open', 'do not open the report when the session ends')
    .option(
      '--keep-raw',
      'keep screenshots, step logs and traces (default: deleted after the report)',
    )
    .option('-y, --yes', 'skip the cost confirmation')
    .action(async (o) => {
      let config;
      try {
        const file = findConfig(process.cwd(), o.config);
        config = mergeConfig(file ? await loadConfigFile(file) : {}, {
          url: o.url,
          tasks: o.task,
          personas: o.persona,
          runs: o.runs,
          seed: o.seed,
          maxSteps: o.maxSteps,
          maxCostUsd: o.maxCost,
          model: o.model,
          effort: o.effort,
          allowedOrigins: o.allow,
          outDir: o.out,
          storageState: o.storageState,
          slowLoadMs: o.slowLoadMs,
          headless: o.headed ? false : undefined,
          allowSleep: o.allowSleep ? true : undefined,
          bundle: o.bundle ? true : undefined,
          open: o.open === false ? false : undefined,
          keepRawData: o.keepRaw ? true : undefined,
        });
      } catch (err) {
        console.error((err as Error).message);
        process.exitCode = 1;
        return;
      }
      for (const task of config.tasks) {
        const r = await runCommand(
          {
            url: config.url,
            task,
            personas: config.personas,
            runs: config.runs,
            seed: config.seed,
            maxSteps: config.maxSteps,
            maxCost: config.maxCostUsd,
            model: config.model,
            effort: config.effort,
            outDir: config.outDir,
            allowedOrigins: config.allowedOrigins,
            yes: Boolean(o.yes),
            headless: config.headless,
            allowSleep: config.allowSleep,
            writeUps: o.writeups !== false,
            slowLoadMs: config.slowLoadMs,
            ...(config.storageState ? { storageState: config.storageState } : {}),
            ...(config.reset ? { reset: config.reset } : {}),
            viewer: { bundle: config.bundle, open: config.open },
            keepRaw: config.keepRawData,
          },
          consoleIo,
        );
        if (!r) {
          process.exitCode = 1;
          return;
        }
      }
    });

  program
    .command('report <session-dir>')
    .description('rebuild signals and the report from a session directory, with no browser')
    .option('--slow-load-ms <ms>', 'slow-load threshold', num)
    .option('--bundle', 'inline screenshots so report.html is one shareable file')
    .option('--open', 'open the report when done')
    .option('--md', 'also write report.md')
    .option('--pdf', 'also write report.pdf (with screenshots)')
    .action(async (dir: string, o) => {
      let html = '';
      if (!existsSync(dir)) {
        console.error(`No such session folder: ${dir}`);
        process.exitCode = 1;
        return;
      }
      try {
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
      } catch (err) {
        console.error((err as Error).message);
        process.exitCode = 1;
        return;
      }
      if (o.md || o.pdf) {
        const report = await readReport(dir);
        for (const f of await exportReport(dir, report, { md: o.md, pdf: o.pdf }))
          console.log(`Wrote ${f}`);
      }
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
    .command('login')
    .description('open a visible browser to log in with a test account and save the session')
    .requiredOption('--url <url>', 'the login page or any page behind it')
    .option('--out <file>', 'where to save the login state', DEFAULT_AUTH_FILE)
    .option('--allow <origins>', 'extra allowed origins or hosts, comma-separated', list, [])
    .action(async (o) => {
      try {
        await loginCommand({ url: o.url, out: o.out, allowedOrigins: o.allow }, consoleIo);
      } catch (err) {
        console.error((err as Error).message);
        process.exitCode = 1;
      }
    });

  program
    .command('doctor')
    .description('check platform, Node, browser and API key')
    .action(() => {
      const checks = runDoctor(currentFacts(), { browserInstalled: chromiumInstalled() });
      console.log(formatChecks(checks));
      if (checks.some((c) => c.status === 'fail')) process.exitCode = 1;
    });

  return program;
}
