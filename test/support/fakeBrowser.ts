import type { ActResult, BrowserDriver, Observation } from '../../src/browser/session.js';
import type { Action, ChangeKind } from '../../src/types/index.js';

/** 1x1 transparent PNG. */
export const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

export interface FakeBrowserOptions {
  /** Change reported for each act() call, in order; the last one repeats. */
  changes?: ChangeKind[];
  elapsedMs?: number;
  url?: string;
  png?: Buffer;
  viewport?: { width: number; height: number };
  regionWords?: number;
}

/** A BrowserDriver for unit tests: no browser, scripted change reports. */
export class FakeBrowser implements BrowserDriver {
  readonly actions: { action: Action; scale: number }[] = [];
  gotoUrl: string | null = null;
  private i = 0;
  constructor(private readonly opts: FakeBrowserOptions = {}) {}

  async goto(url: string): Promise<void> {
    this.gotoUrl = url;
  }

  async observe(): Promise<Observation> {
    return {
      png: this.opts.png ?? TINY_PNG,
      url: this.opts.url ?? 'http://localhost:4100/',
      title: 'Zoo',
      viewport: this.opts.viewport ?? { width: 1280, height: 800 },
      sinceSettledMs: 10,
      consoleErrors: [],
      failedRequests: [],
      slowResponses: [],
      blockedRequests: [],
    };
  }

  async act(action: Action, scale: number): Promise<ActResult> {
    this.actions.push({ action, scale });
    const changes = this.opts.changes ?? ['dom'];
    const kind = changes[Math.min(this.i++, changes.length - 1)]!;
    const url = this.opts.url ?? 'http://localhost:4100/';
    return {
      change:
        action.type === 'read_closely'
          ? null
          : {
              kind,
              navigated: kind === 'navigation',
              urlBefore: url,
              urlAfter: url,
              networkRequests: kind === 'network' ? 1 : 0,
              domMutations: kind === 'dom' ? 3 : 0,
              focusChanged: kind === 'focus',
              inputChanged: kind === 'input',
              settleMs: 100,
            },
      element: null,
      formSubmit: false,
      sameFormAfter: false,
      visibleErrorTexts: [],
      consoleErrors: [],
      failedRequests: [],
      slowResponses: [],
      blockedRequests: [],
      elapsedMs: this.opts.elapsedMs ?? 200,
      region:
        action.type === 'read_closely'
          ? { png: TINY_PNG, wordCount: this.opts.regionWords ?? 40 }
          : null,
    };
  }
}
