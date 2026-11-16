import { api, errorResponse } from '@/lib/server';
import type { JobEvent } from 'standin/ui';

export const dynamic = 'force-dynamic';

/** Server-sent events: the run's output so far, then each new line as it happens. */
export async function GET(request: Request, ctx: RouteContext<'/api/jobs/[id]/events'>) {
  const { id } = await ctx.params;
  const encoder = new TextEncoder();
  let unsubscribe = () => {};
  try {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const send = (e: JobEvent) => {
          try {
            controller.enqueue(encoder.encode(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`));
            if (e.type === 'done') {
              unsubscribe();
              controller.close();
            }
          } catch {
            unsubscribe();
          }
        };
        unsubscribe = api().subscribe(id, send);
        request.signal.addEventListener('abort', () => unsubscribe());
      },
      cancel() {
        unsubscribe();
      },
    });
    return new Response(stream, {
      headers: {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-store, no-transform',
        connection: 'keep-alive',
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
