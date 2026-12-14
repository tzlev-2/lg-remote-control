import { probeTcp } from './io/tcp.ts';
import { networkInterfaces } from 'node:os';
import { createBunWebSocket } from 'hono/bun';
import { readTextFile } from './io/read-text-file.ts';
import type { Runtime } from './ports.ts';

export function createBunRuntime() {
  const { upgradeWebSocket, websocket } = createBunWebSocket();
  const collator = new Intl.Collator('he', { numeric: true });
  const runtime: Runtime = {
    upgradeWebSocket,
    probeTcp,
    readTextFile,
    networkInterfaces: () => networkInterfaces(),
    compareMediaNames: (left, right) => collator.compare(left, right),
    async readStaticFile(path) {
      const file = Bun.file(path);
      return (await file.exists()) ? new Response(file) : null;
    },
    connectTv(target, events) {
      const socket = new WebSocket(target, { tls: { rejectUnauthorized: false } } as any);
      socket.onopen = events.open;
      socket.onmessage = ({ data }) => events.message(data);
      socket.onclose = events.close;
      socket.onerror = events.error;
      return socket;
    },
    fetchImage(url, init) {
      // Screens can use self-signed certificates.
      return fetch(url, { ...init, tls: { rejectUnauthorized: false } });
    }
  };
  return { ...runtime, websocket };
}
