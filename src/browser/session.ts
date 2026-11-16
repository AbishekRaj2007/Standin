import type { Page, Request } from 'playwright';
import type {
  Action,
  ChangeReport,
  ElementInfo,
  FailedRequest,
  Measurements,
  Rect,
} from '../types/index.js';
import { buildChangeReport, focusedValue, focusSignature, readMutations } from './change.js';
import {
  elementAt,
  focusedFormSignature,
  formSignatureAt,
  hasForm,
  isSubmitControl,
  visibleErrorTexts,
  wordsInRect,
} from './measure.js';

export interface Observation {
  png: Buffer;
  url: string;
  title: string;
  viewport: { width: number; height: number };
  sinceSettledMs: number;
  consoleErrors: string[];
  failedRequests: FailedRequest[];
  slowResponses: { url: string; ms: number }[];
  blockedRequests: string[];
}

export interface ActResult {
  change: ChangeReport | null;
  element: ElementInfo | null;
  formSubmit: boolean;
  sameFormAfter: boolean;
  visibleErrorTexts: string[];
  consoleErrors: string[];
  failedRequests: FailedRequest[];
  slowResponses: { url: string; ms: number }[];
  blockedRequests: string[];
  /** Real wall-clock time the action and settling took. */
  elapsedMs: number;
  region: { png: Buffer; wordCount: number } | null;
}

export interface SessionOptions {
  isMobile: boolean;
  slowResponseMs?: number;
  settleMaxMs?: number;
  quietMs?: number;
}

const IGNORED_TYPES = new Set(['websocket', 'eventsource', 'manifest']);
const SCROLL_NOTCH_PX = 100;

/**
 * Everything the harness needs from the browser (PLAN.md Phase 2).
 * Coordinates passed to act() are in downscaled screenshot space; `scale` maps
 * them to CSS pixels.
 */
export class BrowserSession {
  private consoleErrors: string[] = [];
  private failed: FailedRequest[] = [];
  private slow: { url: string; ms: number }[] = [];
  private blocked: string[] = [];
  private inflight = new Map<Request, number>();
  private requestCount = 0;
  private lastActivity = Date.now();
  private navigations = 0;
  private settledAt = Date.now();

  constructor(
    readonly page: Page,
    private readonly opts: SessionOptions,
  ) {
    page.on('console', (m) => {
      if (m.type() === 'error') this.consoleErrors.push(m.text().slice(0, 500));
    });
    page.on('pageerror', (e) => this.consoleErrors.push(`Uncaught: ${e.message}`.slice(0, 500)));
    page.on('request', (r) => {
      if (IGNORED_TYPES.has(r.resourceType())) return;
      this.requestCount++;
      this.inflight.set(r, Date.now());
      this.lastActivity = Date.now();
    });
    const finish = (r: Request) => {
      const t0 = this.inflight.get(r);
      this.inflight.delete(r);
      this.lastActivity = Date.now();
      if (t0 !== undefined && Date.now() - t0 >= (opts.slowResponseMs ?? 1000))
        this.slow.push({ url: r.url(), ms: Date.now() - t0 });
    };
    // A redirected or streamed request may never report "finished"; its response
    // arriving is enough to stop it blocking settle.
    page.on('response', (res) => {
      const r = res.request();
      if (this.inflight.has(r)) finish(r);
      if (res.status() >= 400)
        this.failed.push({ url: r.url(), method: r.method(), status: res.status(), error: null });
    });
    page.on('requestfinished', (r) => {
      finish(r);
      void r
        .response()
        .then((res) => {
          if (res && res.status() >= 400)
            this.failed.push({
              url: r.url(),
              method: r.method(),
              status: res.status(),
              error: null,
            });
        })
        .catch(() => {});
    });
    page.on('requestfailed', (r) => {
      finish(r);
      const error = r.failure()?.errorText ?? 'failed';
      if (error.includes('BLOCKED_BY_CLIENT')) return; // recorded through blocked()
      this.failed.push({ url: r.url(), method: r.method(), status: null, error });
    });
    page.on('framenavigated', (f) => {
      if (f === page.mainFrame()) this.navigations++;
    });
  }

  /** Called by the allowlist route handler. */
  recordBlocked(url: string): void {
    this.blocked.push(url);
  }

  private drain() {
    const out = {
      consoleErrors: this.consoleErrors,
      failedRequests: this.failed,
      slowResponses: this.slow,
      blockedRequests: this.blocked,
    };
    this.consoleErrors = [];
    this.failed = [];
    this.slow = [];
    this.blocked = [];
    return out;
  }

  viewport() {
    return this.page.viewportSize() ?? { width: 1280, height: 800 };
  }

  async goto(url: string): Promise<void> {
    await this.page.goto(url, { waitUntil: 'load' });
    await this.waitForSettle();
  }

  async observe(): Promise<Observation> {
    const png = await this.page.screenshot({ type: 'png', scale: 'css', animations: 'disabled' });
    return {
      png,
      url: this.page.url(),
      title: await this.page.title().catch(() => ''),
      viewport: this.viewport(),
      sinceSettledMs: Date.now() - this.settledAt,
      ...this.drain(),
    };
  }

  /** Waits until no requests are in flight and the DOM has been quiet (PLAN.md 2.5). */
  async waitForSettle(): Promise<number> {
    const t0 = Date.now();
    const max = this.opts.settleMaxMs ?? 15_000;
    const quiet = this.opts.quietMs ?? 500;
    let lastMut = -1;
    await this.page.waitForTimeout(100);
    while (Date.now() - t0 < max) {
      let mut: number;
      try {
        mut = await this.page.evaluate(
          () =>
            (window as unknown as { __standin?: { mutations: number } }).__standin?.mutations ?? 0,
        );
      } catch {
        this.lastActivity = Date.now(); // navigating
        await this.page.waitForTimeout(100);
        continue;
      }
      if (mut !== lastMut) {
        if (lastMut !== -1) this.lastActivity = Date.now();
        lastMut = mut;
      }
      if (this.inflight.size === 0 && Date.now() - this.lastActivity >= quiet) break;
      await this.page.waitForTimeout(100);
    }
    this.settledAt = Date.now();
    return Date.now() - t0;
  }

  toCss(x: number, y: number, scale: number) {
    const vp = this.viewport();
    return {
      x: Math.min(vp.width - 1, Math.max(0, x / scale)),
      y: Math.min(vp.height - 1, Math.max(0, y / scale)),
    };
  }

  /** Full-resolution crop for read_closely (PLAN.md 2.8). Rect in screenshot space. */
  async captureRegion(rect: Rect, scale: number): Promise<{ png: Buffer; wordCount: number }> {
    const vp = this.viewport();
    const x = Math.max(0, rect.x / scale);
    const y = Math.max(0, rect.y / scale);
    const clip = {
      x,
      y,
      width: Math.max(1, Math.min(vp.width - x, rect.width / scale)),
      height: Math.max(1, Math.min(vp.height - y, rect.height / scale)),
    };
    const png = await this.page.screenshot({ type: 'png', scale: 'css', clip });
    return { png, wordCount: await wordsInRect(this.page, clip) };
  }

  async act(action: Action, scale = 1): Promise<ActResult> {
    const t0 = Date.now();
    const urlBefore = this.page.url();
    const navBefore = this.navigations;
    const reqBefore = this.requestCount;
    const mutBefore = await readMutations(this.page);
    const focusBefore = await focusSignature(this.page);
    const valueBefore = action.type === 'type' ? await focusedValue(this.page) : null;
    let element: ElementInfo | null = null;
    let formSubmit = false;
    let formSig: string | null = null;
    let region: ActResult['region'] = null;
    let changes = true;

    switch (action.type) {
      case 'click': {
        const p = this.toCss(action.x, action.y, scale);
        element = await elementAt(this.page, p.x, p.y);
        formSubmit = await isSubmitControl(this.page, p.x, p.y);
        formSig = formSubmit ? await formSignatureAt(this.page, p.x, p.y) : null;
        if (this.opts.isMobile) await this.page.touchscreen.tap(p.x, p.y);
        else await this.page.mouse.click(p.x, p.y);
        break;
      }
      case 'type': {
        element = await this.focusedElement();
        if (action.submit) {
          formSig = await focusedFormSignature(this.page);
          formSubmit = formSig !== null;
        }
        await this.page.keyboard.type(action.text);
        if (action.submit) await this.page.keyboard.press('Enter');
        break;
      }
      case 'scroll': {
        const vp = this.viewport();
        const amount = Math.max(1, Math.min(10, Math.round(action.amount)));
        const dy = (action.direction === 'down' ? 1 : -1) * amount * SCROLL_NOTCH_PX;
        await this.page.mouse.move(vp.width / 2, vp.height / 2);
        await this.page.mouse.wheel(0, dy);
        break;
      }
      case 'back':
        await this.page.goBack({ waitUntil: 'commit' }).catch(() => null);
        break;
      case 'wait':
        await this.page.waitForTimeout(Math.max(0, Math.min(30, action.seconds)) * 1000);
        break;
      case 'read_closely':
        region = await this.captureRegion(action.region, scale);
        changes = false;
        break;
      case 'give_up':
      case 'done':
        changes = false;
        break;
    }

    let change: ChangeReport | null = null;
    let sameFormAfter = false;
    if (changes) {
      const settleMs = await this.waitForSettle();
      const navigated = this.navigations !== navBefore || this.page.url() !== urlBefore;
      const mutAfter = await readMutations(this.page);
      change = buildChangeReport({
        navigated,
        urlBefore,
        urlAfter: this.page.url(),
        networkRequests: this.requestCount - reqBefore,
        domMutations: navigated ? mutAfter : Math.max(0, mutAfter - mutBefore),
        focusChanged: !navigated && focusMovedToField(focusBefore, await focusSignature(this.page)),
        inputChanged:
          !navigated && action.type === 'type' && (await focusedValue(this.page)) !== valueBefore,
        settleMs,
      });
      if (formSig) sameFormAfter = await hasForm(this.page, formSig);
    }
    return {
      change,
      element,
      formSubmit,
      sameFormAfter,
      visibleErrorTexts: await visibleErrorTexts(this.page),
      ...this.drain(),
      elapsedMs: Date.now() - t0,
      region,
    };
  }

  private async focusedElement(): Promise<ElementInfo | null> {
    return this.page
      .evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return null;
        const r = el.getBoundingClientRect();
        return {
          tag: el.tagName.toLowerCase(),
          role: el.getAttribute('role'),
          text: (el.getAttribute('aria-label') || el.getAttribute('name') || el.id || '').slice(
            0,
            120,
          ),
          width: Math.round(r.width),
          height: Math.round(r.height),
          selector: el.id ? `#${el.id}` : el.tagName.toLowerCase(),
        };
      })
      .catch(() => null);
  }
}

/** Merges an observation and the result of acting on it into one Measurements record. */
export function toMeasurements(
  obs: Observation,
  r: ActResult | null,
  isMobile: boolean,
): Measurements {
  return {
    url: obs.url,
    title: obs.title,
    viewport: obs.viewport,
    isMobile,
    sinceSettledMs: obs.sinceSettledMs,
    consoleErrors: [...obs.consoleErrors, ...(r?.consoleErrors ?? [])],
    failedRequests: [...obs.failedRequests, ...(r?.failedRequests ?? [])],
    slowResponses: [...obs.slowResponses, ...(r?.slowResponses ?? [])],
    blockedRequests: [...obs.blockedRequests, ...(r?.blockedRequests ?? [])],
    visibleErrorTexts: r?.visibleErrorTexts ?? [],
    element: r?.element ?? null,
    formSubmit: r?.formSubmit ?? false,
    sameFormAfter: r?.sameFormAfter ?? false,
    change: r?.change ?? null,
    regionWordCount: r?.region?.wordCount ?? null,
    loadMs: r?.change?.navigated ? r.change.settleMs : null,
  };
}

/** What the run loop needs from a browser; BrowserSession implements it. */
export interface BrowserDriver {
  goto(url: string): Promise<void>;
  observe(): Promise<Observation>;
  act(action: Action, scale: number): Promise<ActResult>;
}

function focusMovedToField(before: string, after: string): boolean {
  return after !== 'none' && after !== 'unknown' && after !== before;
}
