import { NextResponse } from 'next/server';
import { api, errorResponse } from '@/lib/server';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    return NextResponse.json(api().estimate(await request.json()));
  } catch (err) {
    return errorResponse(err);
  }
}
