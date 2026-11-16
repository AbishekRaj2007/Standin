'use client';

import { useEffect, useState } from 'react';
import { getJson, type Check } from '@/lib/client';

const MARK = { ok: '✓', warn: '!', fail: '✕' } as const;

export default function SetupPage() {
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getJson<Check[]>('/api/doctor')
      .then(setChecks)
      .catch((e: Error) => setError(e.message));
  }, []);

  const failing = checks?.filter((c) => c.status === 'fail') ?? [];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Setup</h1>
          <p className="muted">What Standin needs on this machine, checked live.</p>
        </div>
      </div>

      <div className="setup-grid">
        <section className="card">
          <h2>Checks</h2>
          {error && <div className="notice error">{error}</div>}
          {!checks && !error && <p className="muted">Checking…</p>}
          {checks && (
            <ul className="checks">
              {checks.map((c) => (
                <li key={c.name}>
                  <span className={`mark ${c.status}`}>{MARK[c.status]}</span>
                  <strong>{c.name}</strong>
                  <span className="muted">{c.detail}</span>
                </li>
              ))}
            </ul>
          )}
          {checks && failing.length === 0 && (
            <p className="notice info small">Everything Standin needs is in place.</p>
          )}
        </section>

        <section className="card">
          <h2>Getting started</h2>
          <ol className="steps">
            <li>
              <strong>Start your app</strong> the way you normally do, for example{' '}
              <code>npm run dev</code>, and note its address.
            </li>
            <li>
              <strong>Credentials.</strong> Export <code>ANTHROPIC_API_KEY</code> or run{' '}
              <code>ant auth login</code> before starting this app.
            </li>
            <li>
              <strong>Apps behind a login:</strong> run{' '}
              <code>pnpm standin login --url &lt;login page&gt;</code> in a terminal, log in with a
              test account, then put <code>.standin/auth.json</code> under Saved login.
            </li>
            <li>
              <strong>Try it on the built-in test app</strong> with planted mistakes:{' '}
              <code>ZOO_DEFECTS=silent-form-error,misleading-link pnpm zoo</code>, then run against{' '}
              <code>http://localhost:4100</code>.
            </li>
          </ol>
          <p className="small muted">
            Defaults for the New run form come from <code>standin.config.*</code> in the project
            folder.
          </p>
        </section>
      </div>
    </>
  );
}
