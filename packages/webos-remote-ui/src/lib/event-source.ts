const RETRY_DELAY = 5_000;
const FALLBACK_INTERVAL = 10_000;
const REFRESH_TIMEOUT = 8_000;

function close(source: EventSource | undefined) {
  try { source?.close(); } catch { /* A browser override can also break close(). */ }
}

/** Keep refreshing while the event stream is unavailable. Returns the subscription cleanup. */
export function watchEventStream(
  url: string,
  event: string,
  receive: (data: string) => void,
  refresh: (signal: AbortSignal) => Promise<void>,
  connectedInterval?: number
) {
  let source: EventSource | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let poll: ReturnType<typeof setInterval> | undefined;
  let interval: number | undefined;
  let refreshing: AbortController | undefined;

  function scheduleRefresh(next: number | undefined) {
    if (interval === next) return;
    interval = next;
    clearInterval(poll);
    refreshing?.abort();
    refreshing = undefined;
    if (next === undefined) return;
    poll = setInterval(() => {
      if (document.visibilityState !== 'visible' || refreshing) return;
      const request = new AbortController();
      refreshing = request;
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(REFRESH_TIMEOUT)]);
      void refresh(signal).catch(() => {}).finally(() => {
        if (refreshing === request) refreshing = undefined;
      });
    }, next);
  }

  function open() {
    let candidate: EventSource | undefined;
    try {
      const stream = new EventSource(url);
      candidate = stream;
      stream.addEventListener(event, (message) => {
        if (source === stream) receive((message as MessageEvent<string>).data);
      });
      stream.addEventListener('open', () => {
        if (source === stream) scheduleRefresh(connectedInterval);
      });
      stream.addEventListener('error', () => {
        if (source !== stream) return;
        scheduleRefresh(FALLBACK_INTERVAL);
        try {
          if (stream.readyState !== EventSource.CLOSED) return; // Native EventSource reconnects.
        } catch { /* The browser override broke readyState. Recreate the stream. */ }
        source = undefined;
        close(stream);
        retry = setTimeout(open, RETRY_DELAY);
      });
      source = stream;
    } catch {
      close(candidate);
      retry = setTimeout(open, RETRY_DELAY);
    }
  }

  scheduleRefresh(FALLBACK_INTERVAL);
  open();
  return () => {
    const stream = source;
    source = undefined;
    clearTimeout(retry);
    scheduleRefresh(undefined);
    close(stream);
  };
}

/** The player endpoint sends its current view in the first data frame. */
export async function readEventSnapshot(url: string, signal: AbortSignal): Promise<string | undefined> {
  const response = await fetch(url, {
    headers: { Accept: 'text/event-stream' },
    cache: 'no-store',
    signal
  });
  if (!response.ok || !response.headers.get('Content-Type')?.startsWith('text/event-stream') || !response.body) {
    await response.body?.cancel();
    return;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      buffer += decoder.decode(value, { stream: true });
      let end: number;
      while ((end = buffer.indexOf('\n\n')) !== -1) {
        const frame = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (frame.startsWith('data: ')) return frame.slice(6);
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}
