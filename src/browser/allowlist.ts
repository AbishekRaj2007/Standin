/**
 * Where the personas' browser may go (CLAUDE.md rule 4).
 *
 * Navigation (a page load in the tab or a frame) stays on the site under test:
 * localhost, the target URL's site, and hosts the user lists in config. Anything
 * else is blocked and recorded, so a persona cannot wander off to another site.
 *
 * Page resources (scripts, styles, fonts, images, API calls) may load from any
 * http(s) host, so real sites render with their CDNs and back ends. Blocking
 * them made deployed apps half-load and produced false findings.
 */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

export function isLocalHost(hostname: string): boolean {
  return LOCAL_HOSTS.has(hostname) || hostname.endsWith('.localhost');
}

function parse(raw: string): URL | null {
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

function matchesEntry(url: URL, entry: string): boolean {
  if (entry.includes('://')) {
    const e = parse(entry);
    return !!e && e.origin === url.origin;
  }
  const e = entry.toLowerCase();
  return e === url.host.toLowerCase() || e === url.hostname.toLowerCase();
}

/**
 * The site of the target URL: its host, the www/non-www twin, and subdomains of
 * the host itself (app.example.com covers api.app.example.com). Never a whole
 * shared domain: a target on x.vercel.app does not allow y.vercel.app.
 */
export function onTargetSite(url: URL, target: string | undefined): boolean {
  const t = target ? parse(target) : null;
  if (!t) return false;
  const host = url.hostname.toLowerCase();
  const base = t.hostname.toLowerCase().replace(/^www\./, '');
  return host === base || host === `www.${base}` || host.endsWith(`.${base}`);
}

export interface Policy {
  /** Extra hosts or origins the user allowed (config `allowedOrigins`, `--allow`). */
  allowed?: readonly string[];
  /** The URL being tested; its site is always allowed. */
  target?: string;
}

/** May the tab or a frame navigate here? */
export function isAllowedNavigation(raw: string, policy: Policy = {}): boolean {
  if (raw === 'about:blank') return true;
  const url = parse(raw);
  if (!url) return false;
  if (url.protocol === 'data:' || url.protocol === 'blob:') return true;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  if (isLocalHost(url.hostname)) return true;
  if (onTargetSite(url, policy.target)) return true;
  return (policy.allowed ?? []).some((entry) => matchesEntry(url, entry));
}

/** May the page load this resource? Any http(s) host; never other schemes such as file:. */
export function isAllowedResource(raw: string): boolean {
  const url = parse(raw);
  if (!url) return false;
  return ['http:', 'https:', 'data:', 'blob:'].includes(url.protocol);
}

/**
 * Kept for callers that check a single URL with no target, such as the old
 * allowlist tests: navigation rules without a target site.
 */
export function isAllowedUrl(raw: string, allowed: readonly string[] = []): boolean {
  return isAllowedNavigation(raw, { allowed });
}
