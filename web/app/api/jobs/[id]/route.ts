import { NextResponse } from 'next/server';
import { api, errorResponse } from '@/lib/server';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, ctx: RouteContext<'/api/jobs/[id]'>) {
  try {
    const { id } = await ctx.params;
    return NextResponse.json(await api().job(id));
  } catch (err) {
    return errorResponse(err);
  }
}
