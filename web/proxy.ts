import { NextResponse, type NextRequest } from 'next/server';

/**
 * Runs spend API money, so this app answers only to itself:
 * - the Host header must be localhost or 127.0.0.1 (blocks DNS rebinding);
 * - a POST must come from this origin with a JSON body (blocks other websites
 *   from starting a run through your browser).
 */
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

export function proxy(request: NextRequest) {
  const host = request.headers.get('host') ?? '';
  if (!LOCAL.test(host)) {
    return NextResponse.json({ error: 'This app only answers on localhost.' }, { status: 403 });
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const origin = request.headers.get('origin');
    if (origin && new URL(origin).host !== host) {
      return NextResponse.json({ error: 'Cross-origin request refused.' }, { status: 403 });
    }
    if (!(request.headers.get('content-type') ?? '').startsWith('application/json')) {
      return NextResponse.json({ error: 'JSON only.' }, { status: 415 });
    }
  }
  return NextResponse.next();
}
