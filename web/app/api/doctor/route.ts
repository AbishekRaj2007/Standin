import { NextResponse } from 'next/server';
import { api, errorResponse } from '@/lib/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json(api().doctor());
  } catch (err) {
    return errorResponse(err);
  }
}
