import type { Browser } from 'playwright';
import type { DeviceProfile } from '../types/index.js';
import { launch, type Launched } from './launch.js';
import { BrowserSession } from './session.js';

export interface OpenOptions {
  device: DeviceProfile;
  allowedOrigins?: readonly string[];
  /** The URL under test: its site is always allowed for navigation. */
  target?: string;
  headless?: boolean;
  tracing?: boolean;
  storageState?: string;
  browser?: Browser;
  slowResponseMs?: number;
}

export interface Opened extends Launched {
  session: BrowserSession;
}

/** Launch plus a BrowserSession wired to the allowlist's block reports. */
export async function openSession(opts: OpenOptions): Promise<Opened> {
  const ref: { session?: BrowserSession } = {};
  const pending: string[] = [];
  const launched = await launch({
    ...opts,
    onBlocked: (url) => (ref.session ? ref.session.recordBlocked(url) : pending.push(url)),
  });
  const session = new BrowserSession(launched.page, {
    isMobile: opts.device.isMobile,
    ...(opts.slowResponseMs ? { slowResponseMs: opts.slowResponseMs } : {}),
  });
  ref.session = session;
  pending.forEach((u) => session.recordBlocked(u));
  return { ...launched, session };
}
