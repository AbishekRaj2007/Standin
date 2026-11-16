import type { Page } from 'playwright';
import type { ElementInfo } from '../types/index.js';

/** Harness-only facts about the element under a point, in CSS pixels (PLAN.md 2.6). */
export async function elementAt(page: Page, x: number, y: number): Promise<ElementInfo | null> {
  return page
    .evaluate(
      ([px, py]) => {
        const hit = document.elementFromPoint(px!, py!);
        if (!hit) return null;
        const interactive = hit.closest(
          'a,button,input,select,textarea,summary,label,[role=button],[role=link],[onclick],[tabindex]',
        );
        const el = (interactive ?? hit) as HTMLElement;
        const r = el.getBoundingClientRect();
        const text = (
          el.innerText ||
          (el as HTMLInputElement).value ||
          el.getAttribute('aria-label') ||
          ''
        )
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 120);
        const sel = el.id ? `#${el.id}` : el.tagName.toLowerCase();
        return {
          tag: el.tagName.toLowerCase(),
          role: el.getAttribute('role'),
          text,
          width: Math.round(r.width),
          height: Math.round(r.height),
          selector: sel,
        };
      },
      [x, y],
    )
    .catch(() => null);
}

/** True if the point lands on a form submit control. */
export async function isSubmitControl(page: Page, x: number, y: number): Promise<boolean> {
  return page
    .evaluate(
      ([px, py]) => {
        const el = document.elementFromPoint(px!, py!)?.closest('button,input') as
          HTMLButtonElement | HTMLInputElement | null;
        if (!el || !el.form) return false;
        return el.type === 'submit' || el.type === 'image';
      },
      [x, y],
    )
    .catch(() => false);
}

/** Whether the focused element sits in a form, for type-with-Enter submits. */
export async function focusedFormSignature(page: Page): Promise<string | null> {
  return page
    .evaluate(() => {
      const el = document.activeElement as HTMLInputElement | null;
      const f = el?.form;
      return f ? `${f.method}:${f.getAttribute('action') ?? ''}` : null;
    })
    .catch(() => null);
}

export async function formSignatureAt(page: Page, x: number, y: number): Promise<string | null> {
  return page
    .evaluate(
      ([px, py]) => {
        const el = document
          .elementFromPoint(px!, py!)
          ?.closest('button,input') as HTMLButtonElement | null;
        const f = el?.form;
        return f ? `${f.method}:${f.getAttribute('action') ?? ''}` : null;
      },
      [x, y],
    )
    .catch(() => null);
}

export async function hasForm(page: Page, signature: string): Promise<boolean> {
  return page
    .evaluate(
      (sig) =>
        [...document.forms].some((f) => `${f.method}:${f.getAttribute('action') ?? ''}` === sig),
      signature,
    )
    .catch(() => false);
}

/** Visible error text: role=alert, aria-invalid fields and .error-like elements. */
export async function visibleErrorTexts(page: Page): Promise<string[]> {
  return page
    .evaluate(() => {
      const els = document.querySelectorAll(
        '[role=alert],[aria-invalid=true],.error,.field-error,[aria-live=assertive]',
      );
      const out: string[] = [];
      els.forEach((e) => {
        const el = e as HTMLElement;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return;
        const t = (el.innerText || '').replace(/\s+/g, ' ').trim();
        if (t) out.push(t.slice(0, 200));
      });
      return out;
    })
    .catch(() => []);
}

/** Words of visible text inside a CSS-pixel rect (for read_closely time cost). */
export async function wordsInRect(
  page: Page,
  rect: { x: number; y: number; width: number; height: number },
): Promise<number> {
  return page
    .evaluate((r) => {
      let words = 0;
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const text = n.textContent ?? '';
        if (!text.trim()) continue;
        const parent = n.parentElement;
        if (parent && ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(parent.tagName)) continue;
        // Count word by word so that partially visible paragraphs count partially.
        const re = /\S+/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(text))) {
          range.setStart(n, m.index);
          range.setEnd(n, m.index + m[0].length);
          const b = range.getBoundingClientRect();
          const cx = b.x + b.width / 2;
          const cy = b.y + b.height / 2;
          if (b.width > 0 && cx >= r.x && cx <= r.x + r.width && cy >= r.y && cy <= r.y + r.height)
            words++;
        }
      }
      return words;
    }, rect)
    .catch(() => 0);
}
