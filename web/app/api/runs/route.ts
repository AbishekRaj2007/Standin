import { NextResponse } from 'next/server';
import { api, errorResponse } from '@/lib/server';

export const dynamic = 'force-dynamic';

/** Starts a run. Spends API money; the page shows the estimate before this is called. */
export async function POST(request: Request) {
  try {
    return NextResponse.json(await api().startRun(await request.json()), { status: 202 });
  } catch (err) {
    return errorResponse(err);
  }
}
