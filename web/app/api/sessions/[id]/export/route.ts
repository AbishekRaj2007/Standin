import { api, errorResponse } from '@/lib/server';

export const dynamic = 'force-dynamic';

/** Downloads a session's report as Markdown (?format=md) or PDF (?format=pdf). */
export async function GET(request: Request, ctx: RouteContext<'/api/sessions/[id]/export'>) {
  try {
    const { id } = await ctx.params;
    const format = new URL(request.url).searchParams.get('format') ?? '';
    const file = await api().exportSession(id, format);
    return new Response(new Uint8Array(file.body), {
      headers: {
        'content-type': file.type,
        'content-disposition': `attachment; filename="${file.filename}"`,
        'cache-control': 'no-store',
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
