import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright';
import { startZoo } from '../../fixtures/zoo/server.js';
import type { DefectId } from '../../fixtures/zoo/defectIds.js';

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => browser?.close());

/** Completes the clean zoo flow with fixed selectors. */
async function completeFlow(page: Page, base: string) {
  await page.goto(base + '/');
  await page.click('#signup-link');
  await page.fill('#name', 'Al Tester');
  await page.fill('#email', 'al@example.com');
  await page.fill('#password', 'password1');
  await Promise.all([
    page.waitForURL('**/dashboard', { timeout: 3000 }),
    page.click('#signup-submit'),
  ]);
  await page.click('#create-project');
  await page.fill('#pname', 'Apollo');
  await page.fill('#pdesc', 'Going to the moon');
  await Promise.all([
    page.waitForURL('**/projects/1', { timeout: 3000 }),
    page.click('#project-submit'),
  ]);
  await page.click('#invite-link');
  await page.fill('#iemail', 'teammate@example.com');
  await page.click('#invite-submit');
  await page.getByText('Invitation sent to teammate@example.com').waitFor({ timeout: 3000 });
}

async function runWith(defects: DefectId[]) {
  const zoo = await startZoo({ port: 0, defects });
  const ctx = await browser.newContext();
  try {
    await completeFlow(await ctx.newPage(), zoo.url);
  } finally {
    await ctx.close();
    await zoo.close();
  }
}

describe('zoo smoke', () => {
  it('completes the clean flow', async () => {
    await runWith([]);
  });
  it('fails with dead-button on', async () => {
    await expect(runWith(['dead-button'])).rejects.toThrow();
  });
});
