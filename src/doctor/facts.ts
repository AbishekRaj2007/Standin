import { readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** System facts, injected so doctor can be tested for every platform. */
export interface SystemFacts {
  platform: NodeJS.Platform;
  arch: string;
  cpuModel: string;
  nodeVersion: string;
  env: Record<string, string | undefined>;
  /** An `ant auth login` profile exists; the SDK reads it when no key is in the environment. */
  anthropicProfile?: boolean;
}

/** Where `ant auth login` keeps credentials; the SDK resolves them on its own. */
export function hasAnthropicProfile(env: Record<string, string | undefined>): boolean {
  const dir = env.ANTHROPIC_CONFIG_DIR ?? path.join(os.homedir(), '.config', 'anthropic');
  try {
    return readdirSync(path.join(dir, 'credentials')).some((f) => f.endsWith('.json'));
  } catch {
    return false;
  }
}

export function currentFacts(): SystemFacts {
  return {
    platform: process.platform,
    arch: process.arch,
    cpuModel: os.cpus()[0]?.model ?? 'unknown',
    nodeVersion: process.version,
    env: process.env,
    anthropicProfile: hasAnthropicProfile(process.env),
  };
}

export type CredentialSource = 'api_key' | 'auth_token' | 'profile' | null;

/** Which credential the SDK will use, in its own order. Never the value itself. */
export function credentialSource(
  f: Pick<SystemFacts, 'env' | 'anthropicProfile'>,
): CredentialSource {
  if (f.env.ANTHROPIC_API_KEY?.trim()) return 'api_key';
  if (f.env.ANTHROPIC_AUTH_TOKEN?.trim()) return 'auth_token';
  if (f.anthropicProfile) return 'profile';
  return null;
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
