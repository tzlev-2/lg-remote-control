import { createHash, randomBytes } from 'node:crypto';
import type { IncomingMessage, Server } from 'node:http';
import { connect as connectTcp, type Socket } from 'node:net';
import { connect as connectTls } from 'node:tls';
import type { Hono } from 'hono';
import { defineWebSocketHelper, WSContext, type WSEvents } from 'hono/ws';
import {
  acceptUpgrade, acceptedResponse, clientUpgrade, headerEnd, maxUpgradeHeaders, selectProtocol, serverUpgrade, websocketAccept,
} from '../core/websocket-handshake.ts';
import type { ConnectTv } from '../ports.ts';
import { createConnection } from './websocket-connection.ts';

function acceptFor(key: string): string {
  return websocketAccept(key, (value) => createHash('sha1').update(value).digest('base64'));
}

// The compiler exposes Event but has no native CloseEvent constructor.
class SocketCloseEvent extends Event {
  constructor(readonly code: number, readonly reason: string, readonly wasClean: boolean) {
    super('close');
  }
}

interface UpgradeEnv {
  upgrade(events: WSEvents): void;
}

function rejectUpgrade(socket: Socket, status: number, reason: string) {
  socket.end(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

export function createWebSocketAdapter() {
  const upgradeWebSocket = defineWebSocketHelper((c, events) => {
    // Check the untyped adapter environment before converting it to the scriptc ABI.
    if (!c.env || !('upgrade' in c.env)) return;
    const env: UpgradeEnv = c.env;
    env.upgrade(events);
    return new Response(null, { status: 204 });
  });

  function attach(server: Server, app: Hono) {
    async function handleUpgrade(incoming: IncomingMessage, socket: Socket, head: Uint8Array) {
      let upgraded = false;
      socket.on('error', () => { if (!upgraded) socket.destroy(); });
      socket.pause();
      try {
        const headers = new Headers();
        for (let i = 0; i < incoming.rawHeaders.length; i += 2) {
          headers.append(incoming.rawHeaders[i], incoming.rawHeaders[i + 1]);
        }
        const key = acceptUpgrade(incoming.method, headers);
        if (key === null) return rejectUpgrade(socket, 400, 'Bad Request');
        const protocol = selectProtocol(headers.get('sec-websocket-protocol'));
        const url = new URL(incoming.url ?? '/', `http://${headers.get('host') ?? 'localhost'}`);
        const request = new Request(url.href, { method: incoming.method, headers });
        const env: UpgradeEnv = {
          upgrade(events) {
            upgraded = true;
            const channel = createConnection(socket, false, {
              open: () => events.onOpen?.(new Event('open'), context),
              message(data) {
                const payload = typeof data === 'string' ? data : data.slice().buffer;
                events.onMessage?.(new MessageEvent('message', { data: payload }), context);
              },
              close: (code, reason, wasClean) => events.onClose?.(new SocketCloseEvent(code, reason, wasClean), context),
              error: () => events.onError?.(new Event('error'), context)
            });
            const context = new WSContext({
              send: (data) => channel.send(data),
              close: (code, reason) => channel.close(code, reason),
              get readyState() { return channel.readyState; },
              raw: channel,
              url,
              protocol,
            });
            socket.on('data', (data: Uint8Array) => { channel.receive(data); });
            socket.write(serverUpgrade(acceptFor(key), protocol));
            channel.open();
            channel.receive(head);
            socket.resume();
          }
        };
        const response = await app.fetch(request, env);
        if (!upgraded) rejectUpgrade(socket, response.status, response.statusText);
      } catch {
        if (upgraded) socket.destroy();
        else rejectUpgrade(socket, 400, 'Bad Request');
      }
    }

    server.on('upgrade', (request: IncomingMessage, socket: Socket, head: Uint8Array) => {
      void handleUpgrade(request, socket, head);
    });
  }

  return { upgradeWebSocket, attach };
}

export const connectTv: ConnectTv = (target, events) => {
  const key = randomBytes(16).toString('base64');
  const accept = acceptFor(key);
  const secure = target.protocol === 'wss:';
  const host = target.hostname.replace(/^\[|\]$/g, '');
  const port = Number(target.port || (secure ? 443 : 80));
  const socket = secure
    ? connectTls({ host, port, rejectUnauthorized: false })
    : connectTcp({ host, port });
  const channel = createConnection(socket, true, {
    open: events.open,
    message: (data) => events.message(typeof data === 'string' ? data : Buffer.from(data)),
    error: events.error,
    close: events.close,
  });
  const sendUpgrade = () => { socket.write(clientUpgrade(target, key)); };
  if (secure) socket.once('secureConnect', sendUpgrade);
  else socket.once('connect', sendUpgrade);

  let upgraded = false;
  const headers = new Uint8Array(maxUpgradeHeaders);
  let length = 0;
  const decoder = new TextDecoder();
  const handshakeTimer = setTimeout(() => { channel.fail(new Error('WebSocket upgrade timed out')); }, 10_000);
  socket.on('close', () => clearTimeout(handshakeTimer));
  socket.on('data', (data: Uint8Array) => {
    if (upgraded) return channel.receive(data);
    const count = Math.min(data.length, headers.length - length);
    headers.set(data.subarray(0, count), length);
    const end = headerEnd(headers.subarray(0, length + count));
    if (end < 0) {
      length += count;
      if (length === headers.length) channel.fail(new Error('WebSocket upgrade headers exceed 16 KiB'));
      return;
    }
    try {
      if (!acceptedResponse(decoder.decode(headers.subarray(0, end)), accept)) throw new Error('WebSocket upgrade rejected');
    } catch (error) {
      channel.fail(error);
      return;
    }
    clearTimeout(handshakeTimer);
    upgraded = true;
    channel.open();
    channel.receive(data.subarray(end - length));
  });

  return channel;
};
