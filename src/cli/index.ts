import { Command } from 'commander';
import { currentFacts, formatChecks, runDoctor } from '../doctor/index.js';

export function buildProgram(): Command {
  const program = new Command();
  program
    .name('standin')
    .description(
      'Send AI personas through a web app in a real browser and report where they got stuck.',
    );

  program
    .command('run')
    .description('run personas against a web app')
    .action(() => notImplemented('run'));

  program
    .command('report')
    .description('rebuild a report from an existing session directory')
    .action(() => notImplemented('report'));

  program
    .command('score')
    .description('score Standin against the zoo fixture app')
    .action(() => notImplemented('score'));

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

function notImplemented(name: string): void {
  console.log(`${name}: not implemented`);
}
