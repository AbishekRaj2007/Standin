/**
 * PLAN.md 3.7: click-accuracy spike. Asks Claude to click named targets on zoo
 * screenshots and measures the hit rate for plain coordinates (structured
 * output) and for Anthropic's computer toolset. Spends API money: prints an
 * estimate and asks first.
 *
 *   pnpm tsx scripts/click-spike.ts [--model claude-opus-5-5] [--yes]
 */
import { chromium, type Page } from 'playwright';
import sharp from 'sharp';
import { z } from 'zod';
import {
  ClaudeStepModel,
  computerToolsetClick,
  costUsd,
  imageTokensFor,
} from '../src/agent/claude.js';
import { loadPrompt } from '../src/agent/prompts.js';
import { consoleIo } from '../src/cli/confirm.js';
import { apiKeyProblem } from '../src/cli/guards.js';
import { hasAnthropicProfile } from '../src/doctor/facts.js';
import { startZoo } from '../fixtures/zoo/server.js';

interface Target {
  page: string;
  selector: string;
  name: string;
}

const TARGETS: Target[] = [
  { page: '/', selector: '#signup-link', name: 'the Sign up button' },
  { page: '/', selector: 'header a[href="/help"]', name: 'the Help link in the header' },
  { page: '/signup', selector: '#name', name: 'the "Your name" text field' },
  { page: '/signup', selector: '#email', name: 'the email address field' },
  { page: '/signup', selector: '#password', name: 'the password field' },
  { page: '/signup', selector: '#signup-submit', name: 'the Create account button' },
  { page: '/dashboard', selector: '#create-project', name: 'the Create project button' },
  { page: '/projects/new', selector: '#pname', name: 'the Project name field' },
  { page: '/projects/new', selector: '#pdesc', name: 'the Description box' },
  { page: '/projects/new', selector: '#project-submit', name: 'the Create project button' },
  { page: '/projects/1', selector: '#invite-link', name: 'the Invite teammate button' },
  { page: '/projects/1/invite', selector: '#invite-submit', name: 'the Send invitation button' },
];
const SCALES = [1, 0.5];

const args = process.argv.slice(2);
const model = args.includes('--model') ? args[args.indexOf('--model') + 1]! : 'claude-opus-5-5';
const yes = args.includes('--yes');

const Point = z.object({ x: z.number(), y: z.number() });

async function main() {
  const keyProblem = apiKeyProblem(process.env, hasAnthropicProfile(process.env));
  if (keyProblem) throw new Error(keyProblem);
  const calls = TARGETS.length * SCALES.length * 2;
  const perCall = costUsd(model, {
    inputTokens: imageTokensFor({ width: 1280, height: 800 }) + 200,
    outputTokens: 800,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
  });
  consoleIo.out(
    `${calls} requests to ${model}, estimated $${(calls * perCall).toFixed(2)} in total.`,
  );
  if (!yes && !(await consoleIo.confirm('Continue?'))) return;

  const zoo = await startZoo({ port: 0 });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const anon = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  // Create an account and a project so the logged-in pages exist.
  await page.goto(zoo.url + '/signup');
  await page.fill('#name', 'Spike');
  await page.fill('#email', 'spike@example.com');
  await page.fill('#password', 'password1');
  await page.click('#signup-submit');
  await page.goto(zoo.url + '/projects/new');
  await page.fill('#pname', 'Apollo');
  await page.fill('#pdesc', 'Moon');
  await page.click('#project-submit');

  const plain = new ClaudeStepModel({ model, effort: 'medium', schema: Point });
  const hits = { plain: 0, toolset: 0 };
  let total = 0;
  let spent = 0;

  for (const scale of SCALES) {
    for (const t of TARGETS) {
      // The landing and sign-up pages are seen logged out, the rest logged in.
      const p = t.page === '/' || t.page === '/signup' ? anon : page;
      await p.goto(zoo.url + t.page);
      const box = await bbox(p, t.selector);
      const full = await p.screenshot({ type: 'png' });
      const w = Math.round(1280 * scale);
      const h = Math.round(800 * scale);
      const png = scale === 1 ? full : await sharp(full).resize(w, h).png().toBuffer();
      const inside = (p: { x: number; y: number } | null) =>
        !!p &&
        p.x / scale >= box.x &&
        p.x / scale <= box.x + box.width &&
        p.y / scale >= box.y &&
        p.y / scale <= box.y + box.height;

      const r1 = await plain.call({
        system: loadPrompt('click'),
        images: [{ png }],
        text: `Picture size: ${w} by ${h} pixels. Where would you click to press ${t.name}?`,
      });
      const p1 = Point.safeParse(r1.json);
      const r2 = await computerToolsetClick({
        model,
        effort: 'medium',
        png,
        instruction: `Click ${t.name}.`,
      });
      spent += r1.usage.costUsd + r2.usage.costUsd;
      const h1 = inside(p1.success ? p1.data : null);
      const h2 = inside(r2.point);
      hits.plain += Number(h1);
      hits.toolset += Number(h2);
      total++;
      consoleIo.out(
        `scale ${scale} ${t.page} ${t.name}: plain ${h1 ? 'hit' : 'MISS'}, toolset ${h2 ? 'hit' : 'MISS'}`,
      );
    }
  }
  await browser.close();
  await zoo.close();
  consoleIo.out(
    `\nplain coordinates: ${hits.plain}/${total} (${pct(hits.plain, total)})\n` +
      `computer toolset:  ${hits.toolset}/${total} (${pct(hits.toolset, total)})\n` +
      `spent $${spent.toFixed(3)} on ${model}`,
  );
}

async function bbox(page: Page, selector: string) {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error(`no box for ${selector}`);
  return b;
}

const pct = (a: number, b: number) => `${Math.round((100 * a) / b)}%`;

await main();
