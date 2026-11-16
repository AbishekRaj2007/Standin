import type { CDPSession, Page } from 'playwright';
import { BENCH_HTML } from './bench.js';
import { setCpuRate } from './throttle.js';

export async function timeBench(page: Page): Promise<number> {
  await page.setContent(BENCH_HTML, { waitUntil: 'load' });
  return page.evaluate(() => (window as unknown as { __benchMs: number }).__benchMs);
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
}

export interface Calibration {
  baseMs: number;
  targetMs: number;
  factor: number;
  achievedMs: number;
}

/**
 * Pick the CDP CPU slowdown that brings the benchmark to targetMs on this machine
 * (PLAN.md 2.9), so Signal's "phone" is equally slow everywhere.
 */
export async function calibrateCpu(
  page: Page,
  cdp: CDPSession,
  targetMs: number,
  samples = 3,
): Promise<Calibration> {
  await setCpuRate(cdp, 1);
  await timeBench(page); // warm up the JIT
  const base: number[] = [];
  for (let i = 0; i < samples; i++) base.push(await timeBench(page));
  const baseMs = median(base);
  let factor = Math.max(1, targetMs / baseMs);
  await setCpuRate(cdp, factor);
  let achievedMs = median([await timeBench(page), await timeBench(page), await timeBench(page)]);
  // One correction pass: throttling is not perfectly linear.
  if (factor > 1 && Math.abs(achievedMs - targetMs) / targetMs > 0.1) {
    factor = Math.max(1, factor * (targetMs / achievedMs));
    await setCpuRate(cdp, factor);
    achievedMs = median([await timeBench(page), await timeBench(page), await timeBench(page)]);
  }
  await page.goto('about:blank');
  return { baseMs, targetMs, factor: Math.round(factor * 100) / 100, achievedMs };
}
