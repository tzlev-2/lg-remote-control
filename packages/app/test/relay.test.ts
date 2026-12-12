import { expect, test } from 'bun:test';
import { STORED_KEY } from '../src/remote/core/keys.ts';
import { createRelay } from '../src/remote/io/relay.ts';
import type { RelayTvs } from '../src/remote/ports.ts';
import type { ConnectTv } from '../src/runtime/ports.ts';

const tvIp = '192.168.0.50';
const target = new URL(`wss://${tvIp}:3001`);
const registered = '{"type":"registered","id":"r","payload":{"client-key":"new-key"}}';

function fakeTv() {
  const sent: string[] = [];
  let events: Parameters<ConnectTv>[1] | undefined;
  const connectTv: ConnectTv = (_target, given) => {
    events = given;
    return { readyState: WebSocket.OPEN, send: (text: string) => void sent.push(String(text)), close() {} } as ReturnType<ConnectTv>;
  };
  return { connectTv, sent, events: () => events! };
}

function fakeClient() {
  const sent: string[] = [];
  const closed: [number, string][] = [];
  return { sent, closed, client: { send: (text: string) => void sent.push(text), close: (code: number, reason: string) => void closed.push([code, reason]) } };
}

function store(known: boolean, saveKey: (ip: string, key: string) => Promise<void> = async () => {}): RelayTvs<string> & { added: string[] } {
  const added: string[] = [];
  return { added, isKnown: () => known, keyFor: () => (known ? 'saved-key' : undefined), saveKey, async addWithKey(tv, key) { added.push(`${tv}:${key}`); } };
}

test('הרישום מקבל את המפתח השמור, והדפדפן מקבל סמן רק אחרי השמירה', async () => {
  const tv = fakeTv();
  const browser = fakeClient();
  const saved = Promise.withResolvers<void>();
  const saving: string[] = [];
  const relay = createRelay(tv.connectTv, store(true, async (ip, key) => { saving.push(`${ip}:${key}`); await saved.promise; }), async () => undefined);
  const connection = relay.connection(target);
  connection.onOpen(browser.client);
  tv.events().open();
  expect(browser.sent).toEqual(['{"type":"proxy_connected"}']);

  connection.onMessage('{"type":"register","id":"r","payload":{"pairingType":"PROMPT"}}');
  expect(JSON.parse(tv.sent[0]!)).toEqual({ type: 'register', id: 'r', payload: { pairingType: 'PROMPT', 'client-key': 'saved-key' } });

  const handled = tv.events().message(registered);
  await Bun.sleep(10);
  expect(saving).toEqual([`${tvIp}:new-key`]);
  expect(browser.sent).toHaveLength(1);
  saved.resolve();
  await handled;
  expect(JSON.parse(browser.sent[1]!)).toEqual({ type: 'registered', id: 'r', payload: { 'client-key': STORED_KEY } });
  expect(relay.isOpen(tvIp)).toBe(true);
  connection.onClose();
  expect(relay.isOpen(tvIp)).toBe(false);
});

test('מסך שזוהה ברשת נוסף לרשימה עם המפתח', async () => {
  const tv = fakeTv();
  const browser = fakeClient();
  const tvs = store(false);
  const connection = createRelay(tv.connectTv, tvs, async (ip) => `found-${ip}`).connection(target);
  connection.onOpen(browser.client);
  await tv.events().message(registered);
  expect(tvs.added).toEqual([`found-${tvIp}:new-key`]);
  expect(browser.sent.at(-1)).toContain(STORED_KEY);
});

test('מסך שאינו ברשימה ולא זוהה נסגר ב־1008, בלי שהמפתח מגיע לדפדפן', async () => {
  const tv = fakeTv();
  const browser = fakeClient();
  const connection = createRelay(tv.connectTv, store(false), async () => undefined).connection(target);
  connection.onOpen(browser.client);
  await tv.events().message(registered);
  expect(browser.closed).toEqual([[1008, 'TV is not listed or discovered']]);
  expect(browser.sent.join()).not.toContain('new-key');
});

test('כשל בשמירת המפתח נסגר ב־1011', async () => {
  const tv = fakeTv();
  const browser = fakeClient();
  const error = console.error;
  console.error = () => {};
  try {
    const connection = createRelay(tv.connectTv, store(true, async () => { throw new Error('disk full'); }), async () => undefined).connection(target);
    connection.onOpen(browser.client);
    await tv.events().message(registered);
  } finally {
    console.error = error;
  }
  expect(browser.closed).toEqual([[1011, 'Could not save TV key']]);
  expect(browser.sent.join()).not.toContain('new-key');
});

test('אחרי שהדפדפן נסגר לא שולחים אליו ולא סוגרים אותו', async () => {
  const tv = fakeTv();
  const browser = fakeClient();
  const saved = Promise.withResolvers<void>();
  const connection = createRelay(tv.connectTv, store(true, () => saved.promise), async () => undefined).connection(target);
  connection.onOpen(browser.client);
  const handled = tv.events().message(registered);
  connection.onClose();
  saved.resolve();
  await handled;
  tv.events().message('{"type":"response"}');
  tv.events().close();
  expect(browser.sent).toEqual([]);
  expect(browser.closed).toEqual([]);
});
