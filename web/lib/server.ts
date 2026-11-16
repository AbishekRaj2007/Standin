import 'server-only';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { ApiError, createApi, type StandinApi } from 'standin/ui';

/**
 * One API instance per server process, kept on globalThis so that hot reloads
 * in development do not lose a run that is in progress.
 */
const g = globalThis as unknown as { __standinApi?: StandinApi };

export function api(): StandinApi {
  g.__standinApi ??= createApi({
    // web/ lives inside the Standin project; runs/, personas and config are one level up.
    root: process.env.STANDIN_ROOT ?? path.resolve(process.cwd(), '..'),
  });
  return g.__standinApi;
}

export function errorResponse(err: unknown): NextResponse {
  if (err instanceof ApiError)
    return NextResponse.json({ error: err.message }, { status: err.status });
  const message = err instanceof Error ? err.message : String(err);
  return NextResponse.json({ error: message }, { status: 500 });
}
