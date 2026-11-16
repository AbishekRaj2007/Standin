import os from 'node:os';

/** System facts, injected so doctor can be tested for every platform. */
export interface SystemFacts {
  platform: NodeJS.Platform;
  arch: string;
  cpuModel: string;
  nodeVersion: string;
  env: Record<string, string | undefined>;
}

export function currentFacts(): SystemFacts {
  return {
    platform: process.platform,
    arch: process.arch,
    cpuModel: os.cpus()[0]?.model ?? 'unknown',
    nodeVersion: process.version,
    env: process.env,
  };
}

export type Chip = 'Apple Silicon' | 'Intel' | null;

/** On macOS, the CPU model names the real chip even when Node runs under Rosetta. */
export function detectChip(facts: Pick<SystemFacts, 'platform' | 'cpuModel' | 'arch'>): Chip {
  if (facts.platform !== 'darwin') return null;
  if (/apple/i.test(facts.cpuModel)) return 'Apple Silicon';
  if (/intel/i.test(facts.cpuModel)) return 'Intel';
  return facts.arch === 'arm64' ? 'Apple Silicon' : 'Intel';
}

export function osName(platform: NodeJS.Platform): string {
  switch (platform) {
    case 'darwin':
      return 'macOS';
    case 'win32':
      return 'Windows';
    case 'linux':
      return 'Linux';
    default:
      return platform;
  }
}
