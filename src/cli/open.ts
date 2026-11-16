import { spawn, type ChildProcess } from 'node:child_process';

export type SpawnFn = (cmd: string, args: string[]) => ChildProcess;

const defaultSpawn: SpawnFn = (cmd, args) =>
  spawn(cmd, args, { stdio: 'ignore', detached: true, windowsHide: true });

/** The platform's "open this file" command (optional helper behind a platform check). */
export function openCommand(platform: NodeJS.Platform, file: string): [string, string[]] | null {
  switch (platform) {
    case 'darwin':
      return ['open', [file]];
    case 'win32':
      return ['cmd', ['/c', 'start', '""', file]];
    case 'linux':
    case 'freebsd':
    case 'openbsd':
      return ['xdg-open', [file]];
    default:
      return null;
  }
}

/** Opens the report in the default browser; never fails the command if it cannot. */
export function openReport(
  file: string,
  platform: NodeJS.Platform = process.platform,
  spawnFn: SpawnFn = defaultSpawn,
): boolean {
  const cmd = openCommand(platform, file);
  if (!cmd) return false;
  try {
    const child = spawnFn(cmd[0], cmd[1]);
    child.on('error', () => {});
    child.unref?.();
    return true;
  } catch {
    return false;
  }
}
