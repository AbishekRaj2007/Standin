import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import type { DeviceProfile } from '../types/index.js';
import { isAllowedNavigation, isAllowedResource } from './allowlist.js';
import { CHANGE_INIT_SCRIPT } from './change.js';

export interface LaunchOptions {
  device: DeviceProfile;
  headless?: boolean;
  allowedOrigins?: readonly string[];
  /** The URL under test: its site is always allowed for navigation. */
  target?: string;
  onBlocked?: (url: string) => void;
  tracing?: boolean;
  storageState?: string;
  browser?: Browser;
}

export interface Launched {
  browser: Browser;
  context: BrowserContext;
  page: Page;
  /** Stops tracing (writing to tracePath if given) and closes everything we own. */
  close(tracePath?: string): Promise<void>;
}

export async function launch(opts: LaunchOptions): Promise<Launched> {
  const ownBrowser = !opts.browser;
  const browser = opts.browser ?? (await chromium.launch({ headless: opts.headless ?? true }));
  const d = opts.device;
  const context = await browser.newContext({
    viewport: d.viewport,
    deviceScaleFactor: d.deviceScaleFactor,
    isMobile: d.isMobile,
    hasTouch: d.hasTouch,
    ...(d.userAgent ? { userAgent: d.userAgent } : {}),
    ...(opts.storageState ? { storageState: opts.storageState } : {}),
  });
  await context.addInitScript(CHANGE_INIT_SCRIPT);
  await context.route('**/*', (route) => {
    const req = route.request();
    const url = req.url();
    const ok = req.isNavigationRequest()
      ? isAllowedNavigation(url, {
          ...(opts.allowedOrigins ? { allowed: opts.allowedOrigins } : {}),
          ...(opts.target ? { target: opts.target } : {}),
        })
      : isAllowedResource(url);
    if (ok) return route.continue();
    opts.onBlocked?.(url);
    return route.abort('blockedbyclient');
  });
  const tracing = opts.tracing ?? true;
  if (tracing) await context.tracing.start({ screenshots: true, snapshots: true });
  const page = await context.newPage();
  return {
    browser,
    context,
    page,
    async close(tracePath) {
      if (tracing) await context.tracing.stop(tracePath ? { path: tracePath } : {}).catch(() => {});
      await context.close().catch(() => {});
      if (ownBrowser) await browser.close().catch(() => {});
    },
  };
}
