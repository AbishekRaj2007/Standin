import { NextResponse } from 'next/server';
import { api, errorResponse } from '@/lib/server';

export const dynamic = 'force-dynamic';

/** Stops a run in progress after its current step; the report covers what was recorded. */
export async function POST(_request: Request, ctx: RouteContext<'/api/jobs/[id]/stop'>) {
  try {
    const { id } = await ctx.params;
    return NextResponse.json(api().stop(id));
  } catch (err) {
    return errorResponse(err);
  }
}
