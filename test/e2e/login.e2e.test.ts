import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { chromium } from 'playwright';
import { startZoo } from '../../fixtures/zoo/server.js';
import { loginCommand } from '../../src/cli/login.js';
import { openSession } from '../../src/browser/open.js';
import { desktop } from '../support/devices.js';

it('9.2 standin login saves storage state that later runs load (zoo with a login wall)', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'standin-login-'));
  const zoo = await startZoo({ port: 0, loginWall: true });
  try {
    // A test account exists; the dashboard is behind the login wall.
    await fetch(zoo.url + '/signup', {
      method: 'POST',
      body: new URLSearchParams({ name: 'Tess', email: 'tess@example.com', password: 'password1' }),
      redirect: 'manual',
    });
    const out = await loginCommand(
      {
        url: zoo.url + '/dashboard',
        out: path.join(dir, 'auth.json'),
        headless: true,
        // Stands in for the developer typing into the visible window.
        waitForUser: async (page) => {
          await page.fill('#lemail', 'tess@example.com');
          await page.fill('#lpassword', 'password1');
          await Promise.all([page.waitForURL('**/dashboard'), page.click('button[type=submit]')]);
        },
      },
      { out: () => {}, err: () => {}, confirm: async () => false },
    );

    const browser = await chromium.launch();
    try {
      const without = await openSession({ device: desktop, browser, tracing: false });
      await without.page.goto(zoo.url + '/dashboard');
      expect(without.page.url()).toContain('/login');
      await without.close();

      const withAuth = await openSession({
        device: desktop,
        browser,
        tracing: false,
        storageState: out,
      });
      await withAuth.page.goto(zoo.url + '/dashboard');
      expect(withAuth.page.url()).toContain('/dashboard');
      expect(await withAuth.page.textContent('h1')).toContain('Welcome, Tess');
      await withAuth.close();
    } finally {
      await browser.close();
    }
  } finally {
    await zoo.close();
    await rm(dir, { recursive: true, force: true });
  }
});

it('9.2 refuses something that is not an http(s) address', async () => {
  await expect(
    loginCommand(
      { url: 'file:///etc/passwd', headless: true },
      { out: () => {}, err: () => {}, confirm: async () => false },
    ),
  ).rejects.toThrow(/Only http and https/);
});
