import { expect, test } from 'bun:test';
import { addKey, STORED_KEY, webos, websocket } from '../src/webos.ts';
import type { TvStore } from '../src/tvs.ts';

test('registration injects the saved key and sends a marker only after persistence', async () => {
  const tvIp = '192.168.0.50';
  const seen = Promise.withResolvers<string>();
  const saving = Promise.withResolvers<string>();
  const saved = Promise.withResolvers<void>();
  const upstream = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch(request, server) {
      if (!server.upgrade(request)) return new Response('Upgrade required', { status: 426 });
    },
    websocket: {
      message(socket, message) {
        seen.resolve(String(message));
        socket.send('{"type":"registered","id":"test","payload":{"client-key":"new-test-key"}}');
      }
    }
  });
  const tvs: TvStore = {
    all: () => [{ name: 'Test TV', ip: tvIp, 'client-key': 'saved-test-key' }],
    async saveKey(ip, key) {
      expect(ip).toBe(tvIp);
      saving.resolve(key);
      await saved.promise;
    },
    async add() {},
    async rename() {},
    async move() {},
    async remove() {}
  };
  const proxy = webos(tvs, undefined, () => new WebSocket(`ws://127.0.0.1:${upstream.port}`));
  const service = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: proxy.routes.fetch, websocket });
  const client = new WebSocket(`ws://127.0.0.1:${service.port}/ws?targetUrl=wss://${tvIp}:3001`);
  const registration = Promise.withResolvers<string>();
  let persisted = false;
  let receivedBeforeSave = false;
  client.onmessage = ({ data }) => {
    if (JSON.parse(data).type === 'proxy_connected') {
      client.send('{"type":"register","id":"test","payload":{"pairingType":"PROMPT"}}');
      return;
    }
    receivedBeforeSave = !persisted;
    registration.resolve(data);
  };
  client.onerror = (error) => registration.reject(error);
  try {
    expect(JSON.parse(await seen.promise)).toEqual({
      type: 'register', id: 'test', payload: { pairingType: 'PROMPT', 'client-key': 'saved-test-key' }
    });
    expect(await saving.promise).toBe('new-test-key');
    // Give the proxy time to forward a message if the save was not awaited.
    await Bun.sleep(20);
    persisted = true;
    saved.resolve();
    expect(JSON.parse(await registration.promise)).toEqual({
      type: 'registered', id: 'test', payload: { 'client-key': STORED_KEY }
    });
    expect(receivedBeforeSave).toBe(false);
    expect(addKey('{"type":"register","extra":true}', 'test')).toContain('"extra":true');
  } finally {
    saved.resolve();
    client.close();
    service.stop(true);
    upstream.stop(true);
  }
});
