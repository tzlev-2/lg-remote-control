import { Hono } from 'hono';
import type { Power } from '../../contract/index.ts';
type Event = Power & { id: string };
type Subscribe = (listener: (event: Event) => void) => () => void;

export function presenceRoutes(all: () => Event[] = () => [], subscribe: Subscribe = () => () => {}) {
  return new Hono().get('/api/tvs/events', () => {
    const encoder = new TextEncoder();
    const heartbeat = encoder.encode(': keepalive\n\n');
    let cleanup = () => {};
    // Hono's streaming helper reads Bun.version, which scriptc 0.5.2 cannot lower.
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const send = (event: Event) => {
          controller.enqueue(encoder.encode(`event: power\ndata: ${JSON.stringify(event)}\n\n`));
        };
        const initial = all();
        for (const event of initial) send(event);
        if (!initial.length) controller.enqueue(heartbeat);
        const unsubscribe = subscribe(send);
        const timer = setInterval(() => {
          if ((controller.desiredSize ?? 0) > 0) controller.enqueue(heartbeat);
        }, 20_000);
        cleanup = () => {
          clearInterval(timer);
          unsubscribe();
        };
      },
      cancel() { cleanup(); }
    });
    return new Response(body, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'X-Accel-Buffering': 'no'
      }
    });
  });
}
