/**
 * The web app's back end, framework-free: the Next.js route handlers in web/
 * call these functions. One run at a time (runs are sequential by design, A10);
 * job state lives in this process.
 */
import { existsSync } from 'node:fs';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { z } from 'zod';
import { KNOWN_MODELS } from '../agent/claude.js';
import { findConfig, loadConfigFile } from '../cli/config.js';
import type { Io } from '../cli/confirm.js';
import { apiKeyProblem, isRemoteTarget, reachProblem, targetProblem } from '../cli/guards.js';
import { planCost, runCommand, RUN_DEFAULTS } from '../cli/runCommand.js';
import { currentFacts, runDoctor, type Check } from '../doctor/index.js';
import { listPersonas, loadPersona } from '../persona/load.js';
import { readReport } from '../report/build.js';
import { reportMarkdownFromDisk, reportPdf } from '../report/export.js';
import { DEFAULT_MODEL, Effort, readSession, SESSION_FILE } from '../types/index.js';

export const RunRequest = z.object({
  url: z.string().min(1),
  task: z.string().min(1),
  personas: z.array(z.string()).min(1),
  runs: z.number().int().min(1).max(10),
  model: z.string().min(1),
  effort: Effort,
  maxSteps: z.number().int().min(1).max(200),
  maxCost: z.number().positive().max(50),
  seed: z.number().int().optional(),
  allowedOrigins: z.array(z.string()).default([]),
  storageState: z.string().optional(),
  writeUps: z.boolean().default(true),
  headed: z.boolean().default(false),
  keepRaw: z.boolean().default(false),
  /** Required for a site that is not on this machine. */
  permission: z.boolean().default(false),
});
export type RunRequest = z.infer<typeof RunRequest>;

export const EstimateRequest = RunRequest.pick({
  personas: true,
  runs: true,
  model: true,
  maxSteps: true,
  maxCost: true,
});

export interface JobView {
  id: string;
  request: RunRequest;
  status: 'running' | 'stopping' | 'stopped' | 'done' | 'failed';
  startedAt: string;
  endedAt: string | null;
  session: string | null;
  error: string | null;
}

export type JobEvent =
  { type: 'line'; line: string } | { type: 'session'; id: string } | { type: 'done'; job: JobView };

interface Job extends Omit<JobView, 'session'> {
  sessionDir: string | null;
  abort: AbortController;
  lines: string[];
  listeners: Set<(e: JobEvent) => void>;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** True when a resolved path stays inside root (no ../ escapes). */
export function within(root: string, target: string): boolean {
  const rel = path.relative(root, target);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export interface StandinApiOptions {
  /** The Standin project folder: personas, standin.config.*, runs/. */
  root: string;
  outDir?: string;
}

export function createApi(opts: StandinApiOptions) {
  const root = path.resolve(opts.root);
  const outDir = path.resolve(root, opts.outDir ?? RUN_DEFAULTS.outDir);
  const jobs = new Map<string, Job>();

  const view = (j: Job): JobView => ({
    id: j.id,
    request: j.request,
    status: j.status,
    startedAt: j.startedAt,
    endedAt: j.endedAt,
    session: j.sessionDir ? path.basename(j.sessionDir) : null,
    error: j.error,
  });
  const running = () =>
    [...jobs.values()].find((j) => j.status === 'running' || j.status === 'stopping') ?? null;

  async function configDefaults(): Promise<Record<string, unknown>> {
    try {
      const file = findConfig(root);
      return file ? ((await loadConfigFile(file)) as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }

  async function meta() {
    const facts = currentFacts();
    const defaults = await configDefaults();
    const personas = listPersonas().map((name) => {
      const p = loadPersona(name);
      return {
        name,
        displayName: p.displayName,
        description: p.description.trim(),
        device: p.device.isMobile ? `${p.device.viewport.width}px phone, throttled` : 'Desktop',
        patienceSeconds: p.patienceSeconds,
      };
    });
    const r = running();
    return {
      personas,
      models: KNOWN_MODELS,
      defaultModel: (defaults.model as string | undefined) ?? DEFAULT_MODEL,
      defaults: {
        url: defaults.url ?? '',
        task: Array.isArray(defaults.tasks) ? (defaults.tasks[0] ?? '') : '',
        personas: defaults.personas ?? ['rush', 'asha', 'signal'],
        runs: defaults.runs ?? 1,
        maxSteps: defaults.maxSteps ?? RUN_DEFAULTS.maxSteps,
        maxCost: defaults.maxCostUsd ?? RUN_DEFAULTS.maxCost,
        effort: defaults.effort ?? RUN_DEFAULTS.effort,
        allowedOrigins: defaults.allowedOrigins ?? [],
        storageState: defaults.storageState ?? '',
        keepRawData: defaults.keepRawData ?? false,
      },
      credentials: apiKeyProblem(facts.env, facts.anthropicProfile) === null,
      outDir: path.relative(root, outDir) || '.',
      running: r ? view(r) : null,
    };
  }

  function doctor(): Check[] {
    let browserInstalled: boolean;
    try {
      browserInstalled = existsSync(chromium.executablePath());
    } catch {
      browserInstalled = false;
    }
    return runDoctor(currentFacts(), { browserInstalled });
  }

  function estimate(body: unknown) {
    const r = EstimateRequest.safeParse(body);
    if (!r.success) throw new ApiError(400, 'Invalid estimate request.');
    const personas = r.data.personas.map((n) => loadPersona(n));
    return planCost(personas, r.data.runs, r.data.model, r.data.maxSteps, r.data.maxCost);
  }

  async function sessions() {
    if (!existsSync(outDir)) return [];
    const out = [];
    for (const e of await readdir(outDir, { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      const dir = path.join(outDir, e.name);
      if (!existsSync(path.join(dir, SESSION_FILE))) continue;
      try {
        const s = await readSession(dir);
        const report = await readReport(dir).catch(() => null);
        const findings = { blocker: 0, major: 0, minor: 0 };
        for (const f of report?.findings ?? []) findings[f.severity]++;
        out.push({
          id: s.id,
          createdAt: s.createdAt,
          url: s.url,
          task: s.task,
          model: s.model,
          personas: s.personas,
          runs: s.runs.length,
          planned: s.personas.length * s.runsPerPersona,
          completed: s.runs.filter((r) => r.outcome === 'done').length,
          gaveUp: s.runs.filter((r) => r.outcome === 'gave_up' || r.outcome === 'out_of_patience')
            .length,
          costUsd: s.totalUsage.costUsd,
          findings,
          topFinding: report?.findings[0]?.writeUp?.title ?? report?.findings[0]?.summary ?? null,
          hasReport: existsSync(path.join(dir, 'report.html')),
        });
      } catch {
        // A half-written or foreign folder is skipped, not fatal.
      }
    }
    return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async function latestShot(sessionDir: string): Promise<string | null> {
    let best: { file: string; t: number } | null = null;
    for (const r of await readdir(sessionDir, { withFileTypes: true }).catch(() => [])) {
      if (!r.isDirectory()) continue;
      const shots = path.join(sessionDir, r.name, 'shots');
      for (const f of await readdir(shots).catch(() => [] as string[])) {
        if (!f.endsWith('.png') || f.includes('-close')) continue;
        const file = path.join(shots, f);
        const t = (await stat(file)).mtimeMs;
        if (!best || t > best.t) best = { file, t };
      }
    }
    return best ? path.relative(outDir, best.file).split(path.sep).join('/') : null;
  }

  async function startRun(body: unknown): Promise<JobView> {
    const r = RunRequest.safeParse(body);
    if (!r.success) {
      const i = r.error.issues[0];
      throw new ApiError(400, `${i?.path.join('.') || 'request'}: ${i?.message}`);
    }
    if (running()) throw new ApiError(409, 'A run is already in progress. Runs go one at a time.');
    if (isRemoteTarget(r.data.url) && !r.data.permission)
      throw new ApiError(
        400,
        `Confirm you own ${new URL(r.data.url).host} or have permission to test it.`,
      );
    const facts = currentFacts();
    const problem =
      targetProblem(r.data.url, r.data.allowedOrigins) ??
      apiKeyProblem(facts.env, facts.anthropicProfile) ??
      (await reachProblem(r.data.url));
    if (problem) throw new ApiError(400, problem);

    const request = r.data;
    const job: Job = {
      id: Date.now().toString(36),
      request,
      status: 'running',
      startedAt: new Date().toISOString(),
      endedAt: null,
      sessionDir: null,
      error: null,
      abort: new AbortController(),
      lines: [],
      listeners: new Set(),
    };
    jobs.set(job.id, job);
    const emit = (e: JobEvent) => job.listeners.forEach((l) => l(e));
    const say = (text: string) => {
      for (const line of text.split('\n')) {
        job.lines.push(line);
        emit({ type: 'line', line });
      }
      if (job.lines.length > 5000) job.lines.splice(0, job.lines.length - 5000);
    };
    // The person saw the estimate and pressed Start, so the confirmation is yes.
    const io: Io = { out: say, err: (l) => say(`! ${l}`), confirm: async () => true };
    void runCommand(
      {
        url: request.url,
        task: request.task,
        personas: request.personas,
        runs: request.runs,
        seed: request.seed,
        maxSteps: request.maxSteps,
        maxCost: request.maxCost,
        model: request.model,
        effort: request.effort,
        outDir,
        allowedOrigins: request.allowedOrigins,
        yes: true,
        headless: !request.headed,
        allowSleep: false,
        writeUps: request.writeUps,
        keepRaw: request.keepRaw,
        ...(request.storageState ? { storageState: path.resolve(root, request.storageState) } : {}),
        viewer: { bundle: false, open: false },
        signal: job.abort.signal,
        onSessionStart: (dir) => {
          job.sessionDir = dir;
          emit({ type: 'session', id: path.basename(dir) });
        },
      },
      io,
    )
      .then((res) => {
        job.status = job.abort.signal.aborted ? 'stopped' : res ? 'done' : 'failed';
        if (!res)
          job.error =
            job.lines
              .filter((l) => l.startsWith('! '))
              .at(-1)
              ?.slice(2) ?? 'failed';
      })
      .catch((err: unknown) => {
        job.status = 'failed';
        job.error = err instanceof Error ? err.message : String(err);
        say(`! ${job.error}`);
      })
      .finally(() => {
        job.endedAt = new Date().toISOString();
        emit({ type: 'done', job: view(job) });
        job.listeners.clear();
      });
    return view(job);
  }

  async function job(id: string) {
    const j = jobs.get(id);
    if (!j) throw new ApiError(404, 'No such run. Runs are kept only while the app is running.');
    return {
      ...view(j),
      lines: j.lines,
      latestShot: j.sessionDir ? await latestShot(j.sessionDir) : null,
    };
  }

  /**
   * Stops a run: the current persona stops before its next step, no further runs
   * start, and the report is built from what was recorded. The step in progress
   * finishes first, so stopping takes a few seconds.
   */
  function stop(id: string): JobView {
    const j = jobs.get(id);
    if (!j) throw new ApiError(404, 'No such run.');
    if (j.status === 'running') {
      j.status = 'stopping';
      j.abort.abort();
      const line = 'Stopping after the current step…';
      j.lines.push(line);
      j.listeners.forEach((l) => l({ type: 'line', line }));
    }
    return view(j);
  }

  /** Replays what happened so far, then streams new events until the run ends. */
  function subscribe(id: string, listener: (e: JobEvent) => void): () => void {
    const j = jobs.get(id);
    if (!j) throw new ApiError(404, 'No such run.');
    for (const line of j.lines) listener({ type: 'line', line });
    if (j.sessionDir) listener({ type: 'session', id: path.basename(j.sessionDir) });
    if (j.status !== 'running' && j.status !== 'stopping') {
      listener({ type: 'done', job: view(j) });
      return () => {};
    }
    j.listeners.add(listener);
    return () => j.listeners.delete(listener);
  }

  /** report.md or report.pdf for a session, made on demand from report.json. */
  async function exportSession(
    id: string,
    format: string,
  ): Promise<{ body: Buffer; type: string; filename: string }> {
    if (format !== 'md' && format !== 'pdf') throw new ApiError(400, 'Format must be md or pdf.');
    const dir = path.resolve(outDir, id);
    if (!within(outDir, dir) || dir === outDir || !existsSync(path.join(dir, SESSION_FILE)))
      throw new ApiError(404, 'No such session.');
    const report = await readReport(dir).catch(() => null);
    if (!report) throw new ApiError(404, 'This session has no report yet.');
    const base = `standin-${id}`;
    // A cleaned-up session has no screenshots left; serve the files saved before cleanup.
    const saved = path.join(dir, format === 'md' ? 'report.md' : 'report.pdf');
    if (existsSync(saved)) {
      return {
        body: await readFile(saved),
        type: format === 'md' ? 'text/markdown; charset=utf-8' : 'application/pdf',
        filename: `${base}.${format}`,
      };
    }
    if (format === 'md') {
      return {
        body: Buffer.from(await reportMarkdownFromDisk(dir, report), 'utf8'),
        type: 'text/markdown; charset=utf-8',
        filename: `${base}.md`,
      };
    }
    return { body: await reportPdf(dir, report), type: 'application/pdf', filename: `${base}.pdf` };
  }

  /** A file under runs/ (reports, screenshots); never anything outside it. */
  async function runFile(rel: string): Promise<{ body: Buffer; type: string }> {
    const file = path.resolve(outDir, rel);
    if (!within(outDir, file)) throw new ApiError(403, 'Outside the runs folder.');
    const types: Record<string, string> = {
      '.html': 'text/html; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.png': 'image/png',
      '.zip': 'application/zip',
    };
    try {
      return {
        body: await readFile(file),
        type: types[path.extname(file)] ?? 'application/octet-stream',
      };
    } catch {
      throw new ApiError(404, 'Not found.');
    }
  }

  return {
    meta,
    doctor,
    estimate,
    sessions,
    startRun,
    stop,
    job,
    subscribe,
    runFile,
    exportSession,
    root,
    outDir,
  };
}

export type StandinApi = ReturnType<typeof createApi>;
