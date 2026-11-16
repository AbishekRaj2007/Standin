import { spawn } from 'node:child_process';
import type { RunExecutor } from './session.js';

export class ResetError extends Error {
  override name = 'ResetError';
}

/**
 * Runs the user's `reset` command from config before a run, so every run starts
 * from the same data (PLAN.md 9.4). The command is the user's own, run through
 * the platform shell; Standin adds no shell commands of its own.
 */
export function runReset(command: string, timeoutMs = 60_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, { shell: true, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr?.on('data', (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-2000);
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(new ResetError(`reset command timed out after ${timeoutMs / 1000} s: ${command}`));
    }, timeoutMs);
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(new ResetError(`reset command could not start: ${err.message}`));
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else
        reject(
          new ResetError(
            `reset command failed (exit ${code}): ${stderr.trim().split('\n').at(-1) ?? command}`,
          ),
        );
    });
  });
}

/** Wraps a run executor so the reset command runs before every run. */
export function withReset(command: string | undefined, execute: RunExecutor): RunExecutor {
  if (!command) return execute;
  return async (i) => {
    await runReset(command);
    return execute(i);
  };
}
