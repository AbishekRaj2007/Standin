import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium, type Page } from 'playwright';
import { isAllowedUrl } from '../browser/allowlist.js';
import type { Io } from './confirm.js';

export const DEFAULT_AUTH_FILE = path.join('.standin', 'auth.json');

export interface LoginOptions {
  url: string;
  out?: string;
  allowedOrigins?: string[];
  /** Only tests run this headless. A person logs in through a visible window. */
  headless?: boolean;
  /** Resolves when the person has logged in. Defaults to pressing Enter in the terminal. */
  waitForUser?: (page: Page) => Promise<void>;
}

async function pressEnter(): Promise<void> {
  const { createInterface } = await import('node:readline/promises');
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    await rl.question('');
  } finally {
    rl.close();
  }
}

/**
 * `standin login` (PLAN.md 9.2): opens a visible browser for the developer to log
 * in with a test account, then saves Playwright storage state to a gitignored
 * file that later runs load with --storage-state or `storageState` in config.
 * Standin never sees or types the password.
 */
export async function loginCommand(opts: LoginOptions, io: Io): Promise<string> {
  if (!isAllowedUrl(opts.url, opts.allowedOrigins)) {
    throw new Error(
      `${opts.url} is not on the allowlist. Add its host to allowedOrigins in standin.config or pass --allow.`,
    );
  }
  const out = path.resolve(opts.out ?? DEFAULT_AUTH_FILE);
  const browser = await chromium.launch({ headless: opts.headless ?? false });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(opts.url);
    io.out(
      'Log in with a TEST account in the browser window. When you are logged in, press Enter here.',
    );
    await (opts.waitForUser ?? (() => pressEnter()))(page);
    await mkdir(path.dirname(out), { recursive: true });
    await context.storageState({ path: out });
    io.out(
      `Saved login to ${out}. Use it with --storage-state ${path.relative(process.cwd(), out)} or storageState in config.`,
    );
    io.out('This file holds session cookies for a test account: keep it out of version control.');
    return out;
  } finally {
    await browser.close();
  }
}
