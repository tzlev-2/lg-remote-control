import { probeTcp } from './io/tcp.ts';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { getMimeType } from 'hono/utils/mime';
import { Agent, fetch as fetchWithDispatcher } from 'undici';
import { compareMediaNames } from '../media/index.ts';
import { readTextFile } from './io/read-text-file.ts';
import { connectTv, createWebSocketAdapter } from './io/websocket-node.ts';
import type { Runtime } from './ports.ts';

export function createNodeRuntime() {
  const app = new Hono();
  const { upgradeWebSocket, attach } = createWebSocketAdapter();
  // Screens can use self-signed certificates. Keep this policy scoped to image requests.
  const dispatcher = new Agent({ connect: { rejectUnauthorized: false } });
  const runtime: Runtime = {
    upgradeWebSocket,
    probeTcp,
    readTextFile,
    // scriptc lowers the direct invocation of node:os.networkInterfaces.
    networkInterfaces: () => networkInterfaces(),
    compareMediaNames,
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
    connectTv,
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
        async fetch(request, env) {
          const response = await app.fetch(request, env);
          const body = response.body;
          // Sending the stream avoids the scriptc 0.5.2 shim's byte-body end() overload.
          return body === null ? response : new Response(body, {
            status: response.status,
            statusText: response.statusText,
            headers: response.headers,
          });
        }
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
