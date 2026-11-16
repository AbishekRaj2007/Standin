import { api, errorResponse } from '@/lib/server';

export const dynamic = 'force-dynamic';

/** Reports and screenshots from the runs folder, and nothing outside it. */
export async function GET(_request: Request, ctx: RouteContext<'/files/[...path]'>) {
  try {
    const { path } = await ctx.params;
    const file = await api().runFile(path.map(decodeURIComponent).join('/'));
    return new Response(new Uint8Array(file.body), {
      headers: { 'content-type': file.type, 'cache-control': 'no-store' },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
