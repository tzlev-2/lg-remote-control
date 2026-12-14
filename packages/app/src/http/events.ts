type Subscribe<T> = (send: (value: T) => void) => () => void;

export function eventStream<T>(
  initial: T[],
  subscribe: Subscribe<T>,
  { event, latest = false }: { event?: string; latest?: boolean } = {}
): Response {
  const encoder = new TextEncoder();
  const heartbeat = encoder.encode(': keepalive\n\n');
  const prefix = event ? `event: ${event}\n` : '';
  let pending: Uint8Array | undefined;
  let cleanup = () => {};
  // Hono's streaming helper reads Bun.version, which scriptc 0.5.2 cannot lower.
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (value: T) => {
        const frame = encoder.encode(`${prefix}data: ${JSON.stringify(value)}\n\n`);
        // A slow player client only needs the latest snapshot it has missed.
        if (latest && (controller.desiredSize ?? 0) <= 0) {
          pending = frame;
          return;
        }
        pending = undefined;
        controller.enqueue(frame);
      };
      for (const value of initial) send(value);
      if (!initial.length) controller.enqueue(heartbeat);
      const unsubscribe = subscribe(send);
      const timer = setInterval(() => {
        if (!pending && (controller.desiredSize ?? 0) > 0) controller.enqueue(heartbeat);
      }, 20_000);
      cleanup = () => {
        clearInterval(timer);
        unsubscribe();
      };
    },
    pull(controller) {
      if (!pending) return;
      const frame = pending;
      pending = undefined;
      controller.enqueue(frame);
    },
    cancel() {
      pending = undefined;
      cleanup();
    }
  });
  return new Response(body, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'X-Accel-Buffering': 'no'
    }
  });
}
