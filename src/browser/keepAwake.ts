import { spawn, type ChildProcess } from 'node:child_process';

export interface KeepAwakeOptions {
  platform: NodeJS.Platform;
  allowSleep: boolean;
  /** Injectable for tests. */
  spawnFn?: (cmd: string, args: string[]) => ChildProcess;
  pid?: number;
}

export interface KeepAwake {
  active: boolean;
  stop(): void;
}

/**
 * On macOS, hold `caffeinate -i` for the duration of a run (PLAN.md 2.10).
 * `-w <pid>` makes caffeinate exit on its own if this process dies uncleanly.
 * Elsewhere, or with --allow-sleep, it does nothing.
 */
export function keepAwake(opts: KeepAwakeOptions): KeepAwake {
  if (opts.platform !== 'darwin' || opts.allowSleep) return { active: false, stop() {} };
  const spawnFn =
    opts.spawnFn ?? ((cmd, args) => spawn(cmd, args, { stdio: 'ignore', detached: false }));
  let child: ChildProcess | null;
  try {
    child = spawnFn('caffeinate', ['-i', '-w', String(opts.pid ?? process.pid)]);
    child.on('error', () => {
      child = null;
    });
  } catch {
    return { active: false, stop() {} };
  }
  const cleanup = () => {
    if (child && child.exitCode === null && !child.killed) child.kill();
    child = null;
  };
  const onSignal = () => cleanup();
  process.once('exit', cleanup);
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  return {
    active: true,
    stop() {
      cleanup();
      process.off('exit', cleanup);
      process.off('SIGINT', onSignal);
      process.off('SIGTERM', onSignal);
    },
  };
}

/** Runs fn with the machine kept awake, always releasing it afterwards. */
export async function withKeepAwake<T>(opts: KeepAwakeOptions, fn: () => Promise<T>): Promise<T> {
  const ka = keepAwake(opts);
  try {
    return await fn();
  } finally {
    ka.stop();
  }
}
