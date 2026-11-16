import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright';
import { startZoo, type Zoo } from '../../fixtures/zoo/server.js';
import type { DefectId } from '../../fixtures/zoo/defectIds.js';
import { openSession, type Opened } from '../../src/browser/open.js';
import { applyThrottle, cdpFor, setNetwork } from '../../src/browser/throttle.js';
import { calibrateCpu } from '../../src/browser/calibrate.js';
import type { DeviceProfile } from '../../src/types/index.js';
import { desktop, phone } from '../support/devices.js';
import { pngSize } from '../support/png.js';

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => browser?.close());

async function withZoo<T>(
  defects: DefectId[],
  device: DeviceProfile,
  fn: (o: Opened, zoo: Zoo) => Promise<T>,
): Promise<T> {
  const zoo = await startZoo({ port: 0, defects, slowMs: 300 });
  const o = await openSession({ device, browser, tracing: false });
  try {
    return await fn(o, zoo);
  } finally {
    await o.close();
    await zoo.close();
  }
}

async function centre(o: Opened, selector: string) {
  const b = await o.page.locator(selector).boundingBox();
  if (!b) throw new Error(`no box for ${selector}`);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

async function clickAt(o: Opened, selector: string, scale = 1) {
  const c = await centre(o, selector);
  return o.session.act({ type: 'click', x: c.x * scale, y: c.y * scale, target: selector }, scale);
}

describe('2.1 launch', () => {
  it('opens the zoo at desktop and at 375px', async () => {
    for (const device of [desktop, phone]) {
      await withZoo([], device, async (o, zoo) => {
        await o.session.goto(zoo.url);
        const obs = await o.session.observe();
        expect(obs.viewport.width).toBe(device.viewport.width);
        expect(pngSize(obs.png).width).toBe(device.viewport.width);
        expect(obs.title).toContain('Zoo Projects');
      });
    }
  });
});

describe('2.2 origin allowlist', () => {
  it('blocks and reports a link to an outside site', async () => {
    await withZoo([], desktop, async (o, zoo) => {
      await o.session.goto(zoo.url + '/__zoo/outside');
      const r = await clickAt(o, '#outside');
      expect(r.blockedRequests.some((u) => u.startsWith('https://example.com'))).toBe(true);
      expect(o.page.url()).not.toContain('example.com');
    });
  });
});

describe('2.3 observe', () => {
  it('reports console errors and failed requests', async () => {
    await withZoo([], desktop, async (o, zoo) => {
      await o.session.goto(zoo.url + '/__zoo/console-error');
      const obs = await o.session.observe();
      expect(obs.url).toContain('/__zoo/console-error');
      expect(obs.consoleErrors.join('\n')).toContain('planted console error');
      expect(
        obs.failedRequests.some((f) => f.url.endsWith('/__zoo/missing.json') && f.status === 404),
      ).toBe(true);
      expect(obs.sinceSettledMs).toBeGreaterThanOrEqual(0);
      // Drained: a second observation starts empty.
      expect((await o.session.observe()).consoleErrors).toEqual([]);
    });
  });
});

describe('2.4 act', () => {
  it('completes sign-up with coordinate clicks only (half-scale screenshot space)', async () => {
    await withZoo([], desktop, async (o, zoo) => {
      await o.session.goto(zoo.url);
      const s = 0.5;
      await clickAt(o, '#signup-link', s);
      expect(o.page.url()).toContain('/signup');
      await clickAt(o, '#name', s);
      await o.session.act({ type: 'type', text: 'Al Tester', submit: false });
      await clickAt(o, '#email', s);
      await o.session.act({ type: 'type', text: 'al@example.com', submit: false });
      await clickAt(o, '#password', s);
      await o.session.act({ type: 'type', text: 'password1', submit: false });
      const r = await clickAt(o, '#signup-submit', s);
      expect(r.formSubmit).toBe(true);
      expect(o.page.url()).toContain('/dashboard');
      await o.session.act({ type: 'scroll', direction: 'down', amount: 2 });
      await o.session.act({ type: 'back' });
      await o.session.act({ type: 'wait', seconds: 0.2 });
    });
  });
});

describe('2.5 change detection', () => {
  it('a dead button changes nothing, a working one changes the DOM', async () => {
    await withZoo([], desktop, async (o, zoo) => {
      await o.session.goto(zoo.url + '/__zoo/buttons');
      expect((await clickAt(o, '#dead')).change?.kind).toBe('none');
      expect((await clickAt(o, '#live')).change?.kind).toBe('dom');
    });
  });
  it('dead-button sign-up reports nothing changed', async () => {
    await withZoo(['dead-button'], desktop, async (o, zoo) => {
      await o.session.goto(zoo.url + '/signup');
      const r = await clickAt(o, '#signup-submit');
      expect(r.change?.kind).toBe('none');
      expect(r.formSubmit).toBe(false);
    });
  });
  it('clicking into a text field reports focus', async () => {
    await withZoo([], desktop, async (o, zoo) => {
      await o.session.goto(zoo.url + '/signup');
      expect((await clickAt(o, '#name')).change?.kind).toBe('focus');
      expect((await o.session.act({ type: 'type', text: 'Al', submit: false })).change?.kind).toBe(
        'input',
      );
      // Clicking a button after a field is not a focus change.
      expect((await clickAt(o, 'h1')).change?.kind).toBe('none');
    });
  });
  it('a working link reports navigation', async () => {
    await withZoo([], desktop, async (o, zoo) => {
      await o.session.goto(zoo.url);
      const r = await clickAt(o, '#signup-link');
      expect(r.change?.kind).toBe('navigation');
      expect(r.change?.urlAfter).toContain('/signup');
    });
  });
});

describe('2.6 element measurement', () => {
  it('tiny-tap-target reports a size under 44px on mobile', async () => {
    await withZoo(['tiny-tap-target'], phone, async (o, zoo) => {
      await o.session.goto(zoo.url);
      const c = await centre(o, '#signup-link');
      const r = await o.session.act({ type: 'click', x: c.x, y: c.y, target: 'Sign up' }, 1);
      expect(r.element?.tag).toBe('a');
      expect(r.element!.height).toBeLessThan(44);
      expect(r.element!.width).toBeLessThan(44);
    });
  });
  it('the clean button is at least 44px', async () => {
    await withZoo([], phone, async (o, zoo) => {
      await o.session.goto(zoo.url);
      const r = await clickAt(o, '#signup-link');
      expect(r.element!.height).toBeGreaterThanOrEqual(44);
      expect(r.element!.text).toBe('Sign up');
    });
  });
});

describe('2.7 throttling', () => {
  it('a throttled load is measurably slower', async () => {
    await withZoo([], desktop, async (o, zoo) => {
      const url = zoo.url + '/__zoo/slow-asset';
      let t0 = Date.now();
      await o.page.goto(url);
      const fast = Date.now() - t0;
      await applyThrottle(o.page, {
        cpuRate: 4,
        network: { latencyMs: 300, downloadKbps: 400, uploadKbps: 200 },
      });
      t0 = Date.now();
      await o.page.goto(url + '?2');
      const slow = Date.now() - t0;
      expect(slow).toBeGreaterThan(fast + 500);
    });
  });
});

describe('2.8 region capture', () => {
  it('returns a full-resolution crop', async () => {
    await withZoo([], desktop, async (o, zoo) => {
      await o.session.goto(zoo.url + '/signup');
      const { png, wordCount } = await o.session.captureRegion(
        { x: 0, y: 0, width: 300, height: 150 },
        0.5,
      );
      expect(pngSize(png)).toEqual({ width: 600, height: 300 });
      expect(wordCount).toBeGreaterThan(0);
    });
  });
});

describe('2.9 throttle calibration', () => {
  it('lands within 20% of the target', async () => {
    await withZoo([], desktop, async (o) => {
      const cdp = await cdpFor(o.page);
      await setNetwork(cdp, null);
      const target = 800;
      const cal = await calibrateCpu(o.page, cdp, target);
      expect(cal.factor).toBeGreaterThanOrEqual(1);
      expect(Math.abs(cal.achievedMs - target) / target).toBeLessThan(0.2);
    });
  });
});
