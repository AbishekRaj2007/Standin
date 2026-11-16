'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { getJson, modelShort, money, when, type SessionSummary } from '@/lib/client';
import { ExportButtons } from './export-buttons';

export default function SessionsPage() {
  const [sessions, setSessions] = useState<SessionSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getJson<SessionSummary[]>('/api/sessions')
      .then(setSessions)
      .catch((e: Error) => setError(e.message));
  }, []);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Sessions</h1>
          <p className="muted">
            Every run of the personas against an app, newest first. Open a report to see the
            findings and replay each step.
          </p>
        </div>
        <Link className="btn" href="/new">
          New run
        </Link>
      </div>

      {error && <div className="notice error">{error}</div>}
      {!sessions && !error && <p className="muted">Loading…</p>}
      {sessions?.length === 0 && (
        <div className="card empty">
          <h2>No sessions yet</h2>
          <p className="muted">
            Start a run: pick your app&apos;s address, describe a task, and choose which personas
            should try it.
          </p>
          <Link className="btn" href="/new">
            Start your first run
          </Link>
        </div>
      )}

      <div className="stack">
        {sessions?.map((s) => (
          <SessionRow key={s.id} s={s} />
        ))}
      </div>
    </>
  );
}

function SessionRow({ s }: { s: SessionSummary }) {
  const total = s.findings.blocker + s.findings.major + s.findings.minor;
  const unfinished = s.runs < s.planned;
  return (
    <article className="session">
      <div>
        <p className="task">{s.task}</p>
        <div className="meta">
          <span>{when(s.createdAt)}</span>
          <span>{s.url}</span>
          <span>{s.personas.join(', ')}</span>
          <span>{modelShort(s.model)}</span>
          <span>
            {s.completed}/{s.runs} completed
            {s.gaveUp ? `, ${s.gaveUp} gave up` : ''}
            {unfinished ? ` (${s.planned - s.runs} not run)` : ''}
          </span>
          <span>{money(s.costUsd)}</span>
        </div>
        {s.topFinding && <p className="small muted top-finding">Top finding: {s.topFinding}</p>}
      </div>
      <div className="side">
        <div className="pills">
          {total === 0 && <span className="pill sev-none">No findings</span>}
          {s.findings.blocker > 0 && (
            <span className="pill sev-blocker">{s.findings.blocker} blocker</span>
          )}
          {s.findings.major > 0 && <span className="pill sev-major">{s.findings.major} major</span>}
          {s.findings.minor > 0 && <span className="pill sev-minor">{s.findings.minor} minor</span>}
        </div>
        {s.hasReport ? (
          <>
            <ExportButtons session={s.id} compact />
            <a className="btn" href={`/files/${s.id}/report.html`} target="_blank" rel="noreferrer">
              Open report
            </a>
          </>
        ) : (
          <span className="small muted">No report yet</span>
        )}
      </div>
    </article>
  );
}
