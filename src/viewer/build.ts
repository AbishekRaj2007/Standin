import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRuns, REPORT_NOTE, type LoadedRun, type Report } from '../report/build.js';
import { detectAll, type DetectOptions, type Signal } from '../signals/index.js';
import { readSession, type StepEvent } from '../types/index.js';

export const VIEWER_FILE = 'report.html';
const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'assets');

export interface ViewerRun {
  runId: string;
  /** Run directory relative to the session directory, with forward slashes. */
  dir: string;
  persona: string;
  outcome: string;
  reason: string;
  patienceBudget: number;
  steps: StepEvent[];
  signals: Signal[];
}

export interface ViewerData {
  report: Report;
  runs: ViewerRun[];
  /** Only with --bundle: screenshots inlined as data URIs, keyed by relative path. */
  shots?: Record<string, string>;
}

export function viewerRuns(loaded: LoadedRun[], opts: DetectOptions = {}): ViewerRun[] {
  return loaded.map((r) => {
    const start = r.events.find((e) => e.kind === 'start');
    const end = r.events.find((e) => e.kind === 'end');
    return {
      runId: r.runId,
      dir: r.dir.split(path.sep).join('/'),
      persona: r.persona,
      outcome: end?.kind === 'end' ? end.outcome : 'error',
      reason: end?.kind === 'end' ? end.reason : '',
      patienceBudget: start?.kind === 'start' ? start.traits.patienceSeconds : 1,
      steps: r.events.filter((e): e is StepEvent => e.kind === 'step'),
      signals: detectAll(r.events, opts),
    };
  });
}

/** JSON that is safe inside a <script> element. */
export function safeJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export async function renderHtml(data: ViewerData): Promise<string> {
  const [css, js] = await Promise.all([
    readFile(path.join(ASSETS, 'viewer.css'), 'utf8'),
    readFile(path.join(ASSETS, 'viewer.js'), 'utf8'),
  ]);
  const r = data.report;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Standin report</title>
<style>${css}</style>
</head>
<body>
<header class="top">
  <h1>Standin report</h1>
  <span class="muted">${esc(r.task)}</span>
  <span class="muted">${esc(r.url)}</span>
  <span class="muted">${r.totalRuns} simulated run${r.totalRuns === 1 ? '' : 's'} · ${esc(r.model)} · $${r.totalCostUsd.toFixed(2)}</span>
</header>
<div class="banner">${esc(REPORT_NOTE)}</div>
<nav class="tabs" id="tabs" role="tablist">
  <button role="tab" data-view="findings" aria-selected="true">Findings</button>
  <button role="tab" data-view="replay" aria-selected="false">Replay</button>
</nav>
<main id="root"></main>
<script type="application/json" id="standin-data">${safeJson(data)}</script>
<script>${js}</script>
</body>
</html>
`;
}

async function inlineShots(sessionDir: string, runs: ViewerRun[]): Promise<Record<string, string>> {
  const shots: Record<string, string> = {};
  for (const run of runs) {
    for (const s of run.steps) {
      for (const rel of [s.screenshot, s.closeReadShot]) {
        if (!rel) continue;
        const key = `${run.dir}/${rel}`;
        try {
          const buf = await readFile(path.join(sessionDir, run.dir, rel));
          shots[key] = `data:image/png;base64,${buf.toString('base64')}`;
        } catch {
          // A missing screenshot leaves a broken image, not a broken report.
        }
      }
    }
  }
  return shots;
}

export interface BuildViewerOptions extends DetectOptions {
  /** Inline screenshots as data URIs so the report is one shareable file (PLAN.md 7.7). */
  bundle?: boolean;
  file?: string;
}

/**
 * Writes report.html into the session directory with the report and events
 * embedded as JSON; screenshots by relative path unless bundled (PLAN.md 7.1).
 */
export async function buildViewer(
  sessionDir: string,
  report: Report,
  opts: BuildViewerOptions = {},
): Promise<string> {
  const session = await readSession(sessionDir);
  const runs = viewerRuns(await loadRuns(sessionDir, session), opts);
  const data: ViewerData = { report, runs };
  if (opts.bundle) data.shots = await inlineShots(sessionDir, runs);
  const file = path.join(sessionDir, opts.file ?? VIEWER_FILE);
  await writeFile(file, await renderHtml(data));
  return file;
}
