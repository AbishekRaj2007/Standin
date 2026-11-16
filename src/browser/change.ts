import type { Page } from 'playwright';
import type { ChangeKind, ChangeReport } from '../types/index.js';

/**
 * Injected into every document: counts DOM mutations for change detection
 * (PLAN.md 2.5). Harness-only; nothing here reaches the persona.
 */
export const CHANGE_INIT_SCRIPT = `(() => {
  if (window.__standin) return;
  const s = { mutations: 0, last: performance.now() };
  window.__standin = s;
  const start = () => {
    new MutationObserver((list) => { s.mutations += list.length; s.last = performance.now(); })
      .observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  };
  if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start);
})();`;

export async function readMutations(page: Page): Promise<number> {
  return page
    .evaluate(
      () => (window as unknown as { __standin?: { mutations: number } }).__standin?.mutations ?? 0,
    )
    .catch(() => 0);
}

export function classifyChange(c: {
  navigated: boolean;
  networkRequests: number;
  domMutations: number;
  focusChanged?: boolean;
  inputChanged?: boolean;
}): ChangeKind {
  if (c.navigated) return 'navigation';
  if (c.networkRequests > 0) return 'network';
  if (c.domMutations > 0) return 'dom';
  if (c.inputChanged) return 'input';
  if (c.focusChanged) return 'focus';
  return 'none';
}

export function buildChangeReport(c: Omit<ChangeReport, 'kind'>): ChangeReport {
  return { ...c, kind: classifyChange(c) };
}

/**
 * Identifies the focused editable field, so a click that puts the cursor in a
 * field counts as a change. Focus on buttons and links is not something a person
 * notices, so it reads as 'none'.
 */
export async function focusSignature(page: Page): Promise<string> {
  return page
    .evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return 'none';
      const editable =
        el.isContentEditable ||
        el.tagName === 'TEXTAREA' ||
        el.tagName === 'SELECT' ||
        (el.tagName === 'INPUT' &&
          !['button', 'submit', 'reset', 'image', 'checkbox', 'radio'].includes(
            (el as HTMLInputElement).type,
          ));
      if (!editable) return 'none';
      const all = [...document.querySelectorAll(el.tagName)];
      return `${el.tagName}:${el.id}:${all.indexOf(el)}`;
    })
    .catch(() => 'unknown');
}

/** Value of the focused field, to see whether typing landed anywhere. */
export async function focusedValue(page: Page): Promise<string | null> {
  return page
    .evaluate(() => {
      const el = document.activeElement as HTMLInputElement | HTMLElement | null;
      if (!el || el === document.body) return null;
      if ('value' in el && typeof el.value === 'string') return el.value;
      return el.isContentEditable ? el.textContent : null;
    })
    .catch(() => null);
}
