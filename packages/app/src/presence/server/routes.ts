import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import type { Power } from '../../contract/index.ts';
type Event = Power & { id: string };
interface PresenceEvents {
  all(): Event[];
  subscribe(listener: (event: Event) => void): () => void;
}

export function presenceRoutes(presence: PresenceEvents) {
  return new Hono().get('/api/tvs/events', c => {
    c.header('X-Accel-Buffering', 'no');
    return streamSSE(c, async stream => {
      let wake = () => {};
      const queue = presence.all();
      const off = presence.subscribe(event => { queue.push(event); wake(); });
      stream.onAbort(() => { off(); wake(); });
      try {
        while (!stream.aborted) {
          while (queue.length && !stream.aborted) {
            await stream.writeSSE({ event: 'power', data: JSON.stringify(queue.shift()) });
          }
          if (stream.aborted) break;
          let timer: ReturnType<typeof setTimeout> | undefined;
          await new Promise<void>(resolve => { wake = resolve; timer = setTimeout(resolve, 20000); });
          clearTimeout(timer);
          if (!queue.length && !stream.aborted) await stream.write(': \n\n');
        }
      } finally { off(); }
    });
  });
}
