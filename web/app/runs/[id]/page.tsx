'use client';

import Link from 'next/link';
import { use, useEffect, useRef, useState } from 'react';
import { getJson, modelShort, postJson, type JobView } from '@/lib/client';
import { ExportButtons } from '../../export-buttons';

const STATUS_LABEL: Record<JobView['status'], string> = {
  running: 'Running',
  stopping: 'Stopping',
  stopped: 'Stopped',
  done: 'Finished',
  failed: 'Failed',
};

type JobDetail = JobView & { lines: string[]; latestShot: string | null };

/** Colour lines by what they are: a step, an action, a run header, token usage, an error. */
function kind(line: string): string {
  if (line.startsWith('! ') || line.startsWith('The run failed')) return 'err';
  if (line.startsWith('[tokens]')) return 'tok';
  if (line.startsWith('===')) return 'head';
  if (line.startsWith('---')) return 'end';
  if (line.trimStart().startsWith('->')) return 'act';
  if (/^step \d+:/.test(line)) return 'step';
  return '';
}

export default function LiveRunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [job, setJob] = useState<JobDetail | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const [shot, setShot] = useState<string | null>(null);
  const [showTokens, setShowTokens] = useState(false);
  const [stopping, setStopping] = useState(false);

  async function stopRun() {
    setStopping(true);
    try {
      const j = await postJson<JobView>(`/api/jobs/${id}/stop`, {});
      setJob((cur) => (cur ? { ...cur, ...j } : cur));
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const [error, setError] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  // Live output over server-sent events.
  useEffect(() => {
    getJson<JobDetail>(`/api/jobs/${id}`)
      .then(setJob)
      .catch((e: Error) => setError(e.message));
    const es = new EventSource(`/api/jobs/${id}/events`);
    const seen: string[] = [];
    es.addEventListener('line', (e) => {
      seen.push((JSON.parse((e as MessageEvent).data) as { line: string }).line);
      setLines([...seen]);
    });
    es.addEventListener('session', (e) => {
      const s = (JSON.parse((e as MessageEvent).data) as { id: string }).id;
      setJob((j) => (j ? { ...j, session: s } : j));
    });
    es.addEventListener('done', (e) => {
      const done = (JSON.parse((e as MessageEvent).data) as { job: JobView }).job;
      setJob((j) => (j ? { ...j, ...done } : j));
      es.close();
    });
    es.onerror = () => es.close();
    return () => es.close();
  }, [id]);

  // The newest screenshot, refreshed while the run is going.
  useEffect(() => {
    if (!job) return;
    const refresh = () =>
      getJson<JobDetail>(`/api/jobs/${id}`)
        .then((j) => j.latestShot && setShot(j.latestShot))
        .catch(() => {});
    refresh();
    if (job.status !== 'running' && job.status !== 'stopping') return;
    const t = setInterval(refresh, 2000);
    return () => clearInterval(t);
  }, [id, job?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = logRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [lines, showTokens]);

  if (error) {
    return (
      <div className="card empty">
        <h2>Run not found</h2>
        <p className="muted">{error}</p>
        <Link className="btn ghost" href="/">
          Back to sessions
        </Link>
      </div>
    );
  }
  if (!job) return <p className="muted">Loading…</p>;

  const shown = showTokens ? lines : lines.filter((l) => !l.startsWith('[tokens]'));
  const runsDone = lines.filter((l) => l.startsWith('--- run')).length;
  const total = job.request.personas.length * job.request.runs;
  const current = [...lines].reverse().find((l) => l.startsWith('==='));

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="task-title">{job.request.task}</h1>
          <p className="muted">
            {job.request.url} · {job.request.personas.join(', ')} · {modelShort(job.request.model)}
          </p>
        </div>
        <div className="head-actions">
          <span className={`status ${job.status}`}>
            {(job.status === 'running' || job.status === 'stopping') && (
              <span className="dot-live" />
            )}
            {STATUS_LABEL[job.status]}
          </span>
          {(job.status === 'running' || job.status === 'stopping') && (
            <button
              className="btn ghost danger"
              disabled={job.status === 'stopping' || stopping}
              onClick={stopRun}
              title="The persona stops after the step it is on; the report covers what was recorded."
            >
              {job.status === 'stopping' || stopping ? 'Stopping…' : 'Stop'}
            </button>
          )}
          {(job.status === 'done' || job.status === 'stopped') && job.session && (
            <>
              <ExportButtons session={job.session} />
              <a
                className="btn"
                href={`/files/${job.session}/report.html`}
                target="_blank"
                rel="noreferrer"
              >
                Open report
              </a>
            </>
          )}
        </div>
      </div>

      {job.status === 'failed' && job.error && <div className="notice error">{job.error}</div>}

      <div className="progress" aria-label="Runs finished">
        <div className="progress-bar">
          <span style={{ width: `${total ? (100 * runsDone) / total : 0}%` }} />
        </div>
        <span className="small muted">
          {runsDone} of {total} runs finished
          {(job.status === 'running' || job.status === 'stopping') && current ? ` · now: ${current.replace(/=/g, '').trim()}` : ''}
        </span>
      </div>

      <div className="live">
        <section className="card">
          <div className="section-head">
            <h2>What the persona sees</h2>
            <span className="small muted">Latest screenshot</span>
          </div>
          <div className="screen">
            {shot ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/files/${shot}?t=${encodeURIComponent(shot)}`} alt="Latest screen" />
            ) : (
              <span className="muted small">Waiting for the first screen…</span>
            )}
          </div>
        </section>

        <section className="card">
          <div className="section-head">
            <h2>Thinking aloud</h2>
            <label className="check small">
              <input
                type="checkbox"
                checked={showTokens}
                onChange={(e) => setShowTokens(e.target.checked)}
              />
              Token usage
            </label>
          </div>
          <div
            className="log"
            ref={logRef}
            onScroll={(e) => {
              const el = e.currentTarget;
              stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
            }}
          >
            {shown.length === 0 && <span className="muted">Starting the browser…</span>}
            {shown.map((l, i) => (
              <div key={i} className={kind(l)}>
                {l || ' '}
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
