import { isAllowedUrl } from '../browser/allowlist.js';
import { credentialSource } from '../doctor/facts.js';
import type { RunOutcome } from '../types/index.js';

/** One-line explanations for the ways a run cannot start or stops early (PLAN.md 9.3). */

export function targetProblem(url: string, allowedOrigins: readonly string[]): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return `"${url}" is not a URL. Pass the full address, for example http://localhost:3000.`;
  }
  if (isAllowedUrl(url, allowedOrigins)) return null;
  return (
    `${parsed.host} is not localhost and not on the allowlist. To test it, add "${parsed.host}" ` +
    `to allowedOrigins in standin.config or pass --allow ${parsed.host}. ` +
    'Only test apps you own or have permission to test.'
  );
}

/** Accepts what the SDK accepts: an API key, an auth token, or an `ant auth login` profile. */
export function apiKeyProblem(
  env: Record<string, string | undefined>,
  anthropicProfile = false,
): string | null {
  return credentialSource({ env, anthropicProfile })
    ? null
    : 'ANTHROPIC_API_KEY is not set. Export it or run `ant auth login` before running personas (see .env.example).';
}

export type FetchLike = (
  url: string,
  init: { method: string; redirect: 'manual'; signal: AbortSignal },
) => Promise<unknown>;

export async function reachProblem(
  url: string,
  fetchFn: FetchLike = fetch as unknown as FetchLike,
  timeoutMs = 10_000,
): Promise<string | null> {
  try {
    await fetchFn(url, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });
    return null;
  } catch (err) {
    const e = err as { cause?: { code?: string }; name?: string; message?: string };
    const why =
      e.cause?.code === 'ECONNREFUSED'
        ? 'connection refused'
        : e.name === 'TimeoutError'
          ? `no answer within ${timeoutMs / 1000} s`
          : (e.cause?.code ?? e.message ?? 'unknown error');
    return `Could not reach ${url} (${why}). Is the app running?`;
  }
}

export function capMessage(outcome: RunOutcome, reason: string): string | null {
  switch (outcome) {
    case 'step_cap':
      return `Stopped: ${reason}. Raise it with --max-steps or maxSteps in config.`;
    case 'cost_cap':
      return `Stopped: ${reason}. Raise it with --max-cost or maxCostUsd in config.`;
    case 'stopped':
      return 'Stopped by you.';
    case 'error':
      return `The run failed: ${reason}`;
    default:
      return null;
  }
}
