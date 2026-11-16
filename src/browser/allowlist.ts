/**
 * Origin allowlist (CLAUDE.md rule 4). Localhost is always allowed; other hosts
 * only when the user's config names them, as an origin ("https://staging.x.com")
 * or a bare host ("staging.x.com").
 */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

export function isLocalHost(hostname: string): boolean {
  return LOCAL_HOSTS.has(hostname) || hostname.endsWith('.localhost');
}

export function isAllowedUrl(raw: string, allowed: readonly string[] = []): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol === 'data:' || url.protocol === 'blob:' || raw === 'about:blank') return true;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  if (isLocalHost(url.hostname)) return true;
  return allowed.some((entry) => {
    if (entry.includes('://')) {
      try {
        return new URL(entry).origin === url.origin;
      } catch {
        return false;
      }
    }
    return entry.toLowerCase() === url.host.toLowerCase() || entry.toLowerCase() === url.hostname;
  });
}
