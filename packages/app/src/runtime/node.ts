import { readFile } from 'node:fs/promises';
import type { IncomingMessage, Server } from 'node:http';
import type { Socket } from 'node:net';
import type { Duplex } from 'node:stream';
import { Collator } from '@formatjs/intl-collator';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { getMimeType } from 'hono/utils/mime';
import { defineWebSocketHelper, WSContext, type WSEvents } from 'hono/ws';
import { Agent, fetch as fetchWithDispatcher } from 'undici';
import WebSocket, { WebSocketServer } from 'ws';
import type { Runtime } from './ports.ts';

interface UpgradeEnv {
  upgrade(events: WSEvents): void;
}

function createWebSocketAdapter() {
  const wss = new WebSocketServer({ noServer: true });
  const upgradeWebSocket = defineWebSocketHelper((c, events) => {
    if (c.req.header('upgrade')?.toLowerCase() !== 'websocket') return;
    const env: UpgradeEnv | undefined = c.env;
    if (!env?.upgrade) return;
    env.upgrade(events);
    return new Response(null, { status: 204 });
  });

  function attach(server: Server, app: Hono) {
    async function handleUpgrade(incoming: IncomingMessage, socket: Socket, head: Buffer) {
      socket.on('error', () => { socket.destroy(); });
      let upgrading = false;
      try {
        const headers = new Headers();
        for (let i = 0; i < incoming.rawHeaders.length; i += 2) {
          headers.append(incoming.rawHeaders[i], incoming.rawHeaders[i + 1]);
        }
        const url = new URL(incoming.url ?? '/', `http://${headers.get('host') ?? 'localhost'}`);
        const request = new Request(url.href, { method: incoming.method, headers });
        const env: UpgradeEnv = {
          upgrade(events) {
            upgrading = true;
            // Node's net.Socket is a Duplex. scriptc declares the native Socket separately.
            wss.handleUpgrade(incoming, socket as Socket & Duplex, head, (ws) => {
              const context = new WSContext({
                send: (data, options) => ws.send(data, options),
                close: (code, reason) => ws.close(code, reason),
                get readyState() { return ws.readyState; },
                raw: ws,
                url,
                protocol: ws.protocol
              });
              ws.binaryType = 'arraybuffer';
              ws.addEventListener('message', (event) => {
                const payload = event.data;
                const data = typeof payload === 'string' || payload instanceof ArrayBuffer
                  ? payload
                  : Uint8Array.from(Array.isArray(payload) ? Buffer.concat(payload) : payload).buffer;
                events.onMessage?.(new MessageEvent('message', { data }), context);
              });
              ws.addEventListener('close', (event) => {
                events.onClose?.(new CloseEvent('close', event), context);
              });
              ws.addEventListener('error', () => events.onError?.(new Event('error'), context));
              events.onOpen?.(new Event('open'), context);
            });
          }
        };
        const response = await app.fetch(request, env);
        if (!upgrading) socket.end(`HTTP/1.1 ${response.status} ${response.statusText}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
      } catch {
        socket.destroy();
      }
    }

    server.on('upgrade', (request: IncomingMessage, socket: Socket, head: Buffer) => {
      void handleUpgrade(request, socket, head);
    });
    server.on('close', () => { wss.close(); });
  }

  return { upgradeWebSocket, attach };
}

export function createNodeRuntime() {
  const app = new Hono();
  const { upgradeWebSocket, attach } = createWebSocketAdapter();
  const collator = new Collator('he', { numeric: true });
  // Screens can use self-signed certificates. Keep this policy scoped to image requests.
  const dispatcher = new Agent({ connect: { rejectUnauthorized: false } });
  const runtime: Runtime = {
    upgradeWebSocket,
    compareMediaNames: (left, right) => collator.compare(left, right),
    async readStaticFile(path) {
      try {
        const file = await readFile(path);
        const asset = path.toLowerCase();
        const mime = asset.endsWith('.webmanifest')
          ? 'application/manifest+json'
          : getMimeType(asset) ?? 'application/octet-stream';
        const contentType = mime === 'application/json' ? 'application/json;charset=utf-8' : mime.replace('; charset=', ';charset=');
        return new Response(new Uint8Array(file), { headers: { 'content-type': contentType, 'content-length': String(file.byteLength) } });
      } catch (error) {
        if (error instanceof Error && 'code' in error &&
          (error.code === 'ENOENT' || error.code === 'ENOTDIR' || error.code === 'EISDIR')) return null;
        throw error;
      }
    },
    connectTv(target, events) {
      const socket = new WebSocket(target, { rejectUnauthorized: false });
      socket.onopen = events.open;
      socket.onmessage = ({ data }) => events.message(data);
      socket.onclose = events.close;
      socket.onerror = events.error;
      return socket;
    },
    async fetchImage(url, init) {
      const response = await fetchWithDispatcher(url, {
        dispatcher,
        redirect: init.redirect,
        signal: init.signal
      });
      const { status, statusText } = response;
      const body = status === 204 || status === 205 || status === 304 ? null : await response.arrayBuffer();
      return new Response(body, { status, statusText, headers: Array.from(response.headers) });
    }
  };

  return {
    ...runtime,
    serve(port: number, routes: Hono) {
      app.route('/', routes);
      const server = serve({
        port,
        fetch: app.fetch
      });
      // Waking a screen can outlast the default request timeout of a server adapter.
      server.setTimeout(120_000);
      if ('requestTimeout' in server) {
        server.requestTimeout = 120_000;
        attach(server, app);
      }
    }
  };
}
