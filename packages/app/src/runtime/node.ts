import { readFile } from 'node:fs/promises';
import { serve } from '@hono/node-server';
import { createNodeWebSocket } from '@hono/node-ws';
import { Hono } from 'hono';
import { getMimeType } from 'hono/utils/mime';
import { Agent } from 'undici';
import WebSocket from 'ws';
import type { Runtime } from './ports.ts';

export function createNodeRuntime() {
  const app = new Hono();
  const { upgradeWebSocket, injectWebSocket } = createNodeWebSocket({ app });
  // Screens can use self-signed certificates. Keep this policy scoped to image requests.
  const dispatcher = new Agent({ connect: { rejectUnauthorized: false } });
  const runtime: Runtime = {
    upgradeWebSocket,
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
    fetchImage(url, init) {
      const options = { ...init, dispatcher };
      return fetch(url, options);
    }
  };

  return {
    ...runtime,
    serve(port: number, routes: Hono) {
      app.route('/', routes);
      const server = serve({
        port,
        fetch: app.fetch,
        serverOptions: { requestTimeout: 120_000 }
      });
      // Waking a screen can outlast the default request timeout of a server adapter.
      server.setTimeout(120_000);
      injectWebSocket(server);
    }
  };
}
