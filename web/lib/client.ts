/** Types and fetch helpers shared by the client pages. */

export interface PersonaInfo {
  name: string;
  displayName: string;
  description: string;
  device: string;
  patienceSeconds: number;
}

export interface JobView {
  id: string;
  status: 'running' | 'stopping' | 'stopped' | 'done' | 'failed';
  startedAt: string;
  endedAt: string | null;
  session: string | null;
  error: string | null;
  request: {
    url: string;
    task: string;
    personas: string[];
    runs: number;
    model: string;
  };
}

export interface Meta {
  personas: PersonaInfo[];
  models: string[];
  defaultModel: string;
  defaults: {
    url: string;
    task: string;
    personas: string[];
    runs: number;
    maxSteps: number;
    maxCost: number;
    effort: string;
    allowedOrigins: string[];
    storageState: string;
    keepRawData: boolean;
  };
  credentials: boolean;
  outDir: string;
  running: JobView | null;
}

export interface SessionSummary {
  id: string;
  createdAt: string;
  url: string;
  task: string;
  model: string;
  personas: string[];
  runs: number;
  planned: number;
  completed: number;
  gaveUp: number;
  costUsd: number;
  findings: { blocker: number; major: number; minor: number };
  topFinding: string | null;
  hasReport: boolean;
}

export interface Check {
  name: string;
  status: 'ok' | 'warn' | 'fail';
  detail: string;
}

export interface Estimate {
  runs: number;
  perStepUsd: number;
  maxUsd: number;
}

export async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { cache: 'no-store' });
  const body = (await r.json()) as T & { error?: string };
  if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
  return body;
}

export async function postJson<T>(url: string, data: unknown): Promise<T> {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(data),
  });
  const body = (await r.json()) as T & { error?: string };
  if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
  return body;
}

export const MODEL_LABELS: Record<string, string> = {
  'claude-haiku-5-5': 'Haiku 5.5 · cheapest, for quick checks',
  'claude-sonnet-5-5': 'Sonnet 5.5 · middle',
  'claude-opus-5-5': 'Opus 5.5 · most reliable findings',
};

export function money(usd: number): string {
  if (usd === 0) return '$0';
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  return `$${usd.toFixed(2)}`;
}

export function when(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function modelShort(model: string): string {
  return model.replace(/^claude-/, '').replace(/-(\d+)-(\d+)$/, ' $1.$2');
}
