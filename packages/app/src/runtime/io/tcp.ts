import { createConnection } from 'node:net';

export function probeTcp(host: string, port: number, timeout: number, signal?: AbortSignal): Promise<boolean> {
  return new Promise(resolve => {
    if (signal?.aborted) return resolve(false);
    const socket = createConnection({ host, port });
    let done = false;
    function finish(open: boolean) {
      if (done) return;
      done = true;
      signal?.removeEventListener('abort', abort);
      socket.destroy();
      resolve(open);
    }
    function abort() { finish(false); }
    signal?.addEventListener('abort', abort, { once: true });
    socket.setTimeout(timeout, () => finish(false));
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
  });
}
