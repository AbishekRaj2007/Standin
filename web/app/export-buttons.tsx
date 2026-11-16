'use client';

import { useState } from 'react';

type Format = 'md' | 'pdf';

const LABEL: Record<Format, string> = { md: 'Markdown', pdf: 'PDF' };

/**
 * Download a session's report as Markdown or PDF. The PDF is rendered on demand
 * by a headless browser, which takes a few seconds, so the button shows progress.
 */
export function ExportButtons({
  session,
  compact = false,
}: {
  session: string;
  compact?: boolean;
}) {
  const [busy, setBusy] = useState<Format | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function download(format: Format) {
    setBusy(format);
    setError(null);
    try {
      const r = await fetch(`/api/sessions/${encodeURIComponent(session)}/export?format=${format}`);
      if (!r.ok) {
        const body = (await r.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `HTTP ${r.status}`);
      }
      const name =
        /filename="([^"]+)"/.exec(r.headers.get('content-disposition') ?? '')?.[1] ??
        `standin-${session}.${format}`;
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <span className={`export${compact ? ' compact' : ''}`}>
      {(['md', 'pdf'] as const).map((f) => (
        <button
          key={f}
          type="button"
          className="btn ghost"
          disabled={busy !== null}
          onClick={() => download(f)}
          title={
            f === 'pdf' ? 'Report with screenshots, ready to print or share' : 'Plain-text report'
          }
        >
          <span aria-hidden="true" className="dl">
            ↓
          </span>
          {busy === f ? (f === 'pdf' ? 'Making PDF…' : 'Preparing…') : LABEL[f]}
        </button>
      ))}
      {error && <span className="export-error small">{error}</span>}
    </span>
  );
}
