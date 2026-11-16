import { NextResponse } from 'next/server';
import { api, errorResponse } from '@/lib/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json(await api().meta());
  } catch (err) {
    return errorResponse(err);
  }
}
