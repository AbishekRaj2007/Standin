'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import {
  getJson,
  MODEL_LABELS,
  money,
  postJson,
  type Estimate,
  type JobView,
  type Meta,
} from '@/lib/client';

interface Form {
  url: string;
  task: string;
  personas: string[];
  runs: number;
  model: string;
  effort: string;
  maxSteps: number;
  maxCost: number;
  allowedOrigins: string;
  storageState: string;
  seed: string;
  writeUps: boolean;
  headed: boolean;
  keepRaw: boolean;
  permission: boolean;
}

const EFFORTS = ['low', 'medium', 'high'];

/** The host of a target that is not on this machine, or null. */
function remoteHost(url: string): string | null {
  try {
    const h = new URL(url).hostname;
    const local =
      ['localhost', '127.0.0.1', '[::1]', '::1'].includes(h) || h.endsWith('.localhost');
    return local ? null : new URL(url).host;
  } catch {
    return null;
  }
}

export default function NewRunPage() {
  const router = useRouter();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    getJson<Meta>('/api/meta')
      .then((m) => {
        setMeta(m);
        setForm({
          url: m.defaults.url || 'http://localhost:3000',
          task: m.defaults.task,
          personas: m.defaults.personas.filter((p) => m.personas.some((x) => x.name === p)),
          runs: m.defaults.runs,
          model: m.defaultModel,
          effort: m.defaults.effort,
          maxSteps: m.defaults.maxSteps,
          maxCost: m.defaults.maxCost,
          allowedOrigins: m.defaults.allowedOrigins.join(', '),
          storageState: m.defaults.storageState,
          seed: '',
          writeUps: true,
          headed: false,
          keepRaw: m.defaults.keepRawData,
          permission: false,
        });
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  const estimateKey = form
    ? JSON.stringify([form.personas, form.runs, form.model, form.maxSteps, form.maxCost])
    : '';
  useEffect(() => {
    if (!form || form.personas.length === 0) return setEstimate(null);
    const t = setTimeout(() => {
      postJson<Estimate>('/api/estimate', {
        personas: form.personas,
        runs: form.runs,
        model: form.model,
        maxSteps: form.maxSteps,
        maxCost: form.maxCost,
      })
        .then(setEstimate)
        .catch(() => setEstimate(null));
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estimateKey]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) =>
    setForm((f) => (f ? { ...f, [k]: v } : f));

  const problems = useMemo(() => {
    if (!form) return [];
    const out: string[] = [];
    if (!/^https?:\/\//.test(form.url))
      out.push('The app address must start with http:// or https://.');
    if (!form.task.trim()) out.push('Describe the task the personas should try.');
    if (form.personas.length === 0) out.push('Pick at least one persona.');
    if (remoteHost(form.url) && !form.permission)
      out.push('Confirm you own this site or have permission to test it.');
    return out;
  }, [form]);

  async function start() {
    if (!form || problems.length) return;
    setStarting(true);
    setError(null);
    try {
      const job = await postJson<JobView>('/api/runs', {
        url: form.url.trim(),
        task: form.task.trim(),
        personas: form.personas,
        runs: form.runs,
        model: form.model,
        effort: form.effort,
        maxSteps: form.maxSteps,
        maxCost: form.maxCost,
        allowedOrigins: form.allowedOrigins
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        ...(form.storageState.trim() ? { storageState: form.storageState.trim() } : {}),
        ...(form.seed.trim() ? { seed: Number.parseInt(form.seed, 10) } : {}),
        writeUps: form.writeUps,
        headed: form.headed,
        keepRaw: form.keepRaw,
        permission: form.permission,
      });
      router.push(`/runs/${job.id}`);
    } catch (e) {
      setError((e as Error).message);
      setStarting(false);
    }
  }

  if (!meta || !form) {
    return error ? <div className="notice error">{error}</div> : <p className="muted">Loading…</p>;
  }

  const busy = meta.running !== null;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>New run</h1>
          <p className="muted">
            The personas try your task in a real browser. Each step is one Claude request, so a run
            costs money; the estimate is on the right.
          </p>
        </div>
      </div>

      {!meta.credentials && (
        <div className="notice error">
          No Anthropic credentials found. Export <code>ANTHROPIC_API_KEY</code> or run{' '}
          <code>ant auth login</code>, then restart this app. See <Link href="/setup">Setup</Link>.
        </div>
      )}
      {busy && (
        <div className="notice info">
          A run is in progress. Runs go one at a time:{' '}
          <Link href={`/runs/${meta.running!.id}`}>watch it</Link>.
        </div>
      )}

      <div className="form-grid">
        <div className="card">
          <label className="field">
            <span>App address</span>
            <input
              type="url"
              value={form.url}
              onChange={(e) => set('url', e.target.value)}
              placeholder="http://localhost:3000"
            />
            <small>
              Any address works: your localhost app, a staging site or a deployed site. The personas
              stay on this site; links to other websites are blocked and recorded.
            </small>
          </label>
          {remoteHost(form.url) && (
            <label className="check permission">
              <input
                type="checkbox"
                checked={form.permission}
                onChange={(e) => set('permission', e.target.checked)}
              />
              <span>
                I own <strong>{remoteHost(form.url)}</strong> or have permission to test it. The
                personas will create real accounts and submit real forms there.
              </span>
            </label>
          )}

          <label className="field">
            <span>Task</span>
            <textarea
              value={form.task}
              onChange={(e) => set('task', e.target.value)}
              placeholder="Sign up and create your first project"
            />
            <small>What a new user would try to do, in plain words.</small>
          </label>

          <div className="field">
            <span>Personas</span>
            <div className="personas">
              {meta.personas.map((p) => (
                <label key={p.name} className="persona">
                  <input
                    type="checkbox"
                    checked={form.personas.includes(p.name)}
                    onChange={(e) =>
                      set(
                        'personas',
                        e.target.checked
                          ? [...form.personas, p.name]
                          : form.personas.filter((x) => x !== p.name),
                      )
                    }
                  />
                  <strong>{p.displayName}</strong>
                  <span className="small muted">
                    {p.device} · {p.patienceSeconds} s patience
                  </span>
                  <span className="desc">{p.description}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="row field">
            <label>
              <span className="label">Model</span>
              <select value={form.model} onChange={(e) => set('model', e.target.value)}>
                {meta.models.map((m) => (
                  <option key={m} value={m}>
                    {MODEL_LABELS[m] ?? m}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="label">Runs per persona</span>
              <input
                type="number"
                min={1}
                max={10}
                value={form.runs}
                onChange={(e) => set('runs', Math.max(1, Number(e.target.value) || 1))}
              />
            </label>
            <label>
              <span className="label">Effort</span>
              <select value={form.effort} onChange={(e) => set('effort', e.target.value)}>
                {EFFORTS.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          </div>

          <details className="more">
            <summary>More options</summary>
            <div className="row field">
              <label>
                <span className="label">Step cap per run</span>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={form.maxSteps}
                  onChange={(e) => set('maxSteps', Math.max(1, Number(e.target.value) || 1))}
                />
              </label>
              <label>
                <span className="label">Cost cap per run ($)</span>
                <input
                  type="number"
                  min={0.05}
                  step={0.05}
                  value={form.maxCost}
                  onChange={(e) => set('maxCost', Math.max(0.05, Number(e.target.value) || 0.05))}
                />
              </label>
              <label>
                <span className="label">Seed</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={form.seed}
                  onChange={(e) => set('seed', e.target.value.replace(/[^\d]/g, ''))}
                  placeholder="random"
                />
              </label>
            </div>
            <label className="field">
              <span>Other allowed hosts</span>
              <input
                type="text"
                value={form.allowedOrigins}
                onChange={(e) => set('allowedOrigins', e.target.value)}
                placeholder="staging.example.com"
              />
              <small>
                Comma-separated. Extra sites the personas may open, such as a separate login site.
                Images, fonts and scripts load from anywhere without listing them.
              </small>
            </label>
            <label className="field">
              <span>Saved login</span>
              <input
                type="text"
                value={form.storageState}
                onChange={(e) => set('storageState', e.target.value)}
                placeholder=".standin/auth.json"
              />
              <small>
                From <code>pnpm standin login --url …</code>, for apps behind a login.
              </small>
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={form.writeUps}
                onChange={(e) => set('writeUps', e.target.checked)}
              />
              Write up findings in plain language (one extra Claude call)
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={form.headed}
                onChange={(e) => set('headed', e.target.checked)}
              />
              Show the browser window while it runs
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={form.keepRaw}
                onChange={(e) => set('keepRaw', e.target.checked)}
              />
              Keep screenshots and raw data after the run
            </label>
            <small className="check-help">
              Off by default: once the report is made, screenshots, step logs and traces are
              deleted. The report (web page, PDF and Markdown) is kept, with the key screenshots
              inside it.
            </small>
          </details>
        </div>

        <aside className="card summary">
          <h2>Summary</h2>
          <dl>
            <dt>Runs</dt>
            <dd>{form.personas.length * form.runs}</dd>
            <dt>Model</dt>
            <dd>{form.model.replace('claude-', '')}</dd>
            <dt>Per step</dt>
            <dd>{estimate ? `≈ ${money(estimate.perStepUsd)}` : '—'}</dd>
          </dl>
          <div className="muted small">At most</div>
          <div className="cost">{estimate ? money(estimate.maxUsd) : '—'}</div>
          <p className="small muted">
            If every run hit its step or cost cap. Usually much less: one sign-up run on Haiku costs
            under a cent, on Opus about $0.10.
          </p>
          {problems.length > 0 && (
            <ul className="problems small">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
          {error && <div className="notice error">{error}</div>}
          <button
            className="btn big wide"
            disabled={starting || busy || problems.length > 0 || !meta.credentials}
            onClick={start}
          >
            {starting
              ? 'Starting…'
              : `Start run${estimate ? ` · up to ${money(estimate.maxUsd)}` : ''}`}
          </button>
        </aside>
      </div>
    </>
  );
}
