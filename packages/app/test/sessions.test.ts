import { expect, test } from 'bun:test';
import type { ClockPort } from 'lg-webos-remote/browser';
import { parseCommand } from '../src/remote/core/command.ts';
import { createSessions, type SessionTvs } from '../src/remote/io/sessions.ts';
import { sessionRoutes } from '../src/remote/server/sessions.ts';
import type { ConnectTv } from '../src/runtime/ports.ts';

const tvIp = '192.168.0.50';
const idleMs = 60_000;

type Answer = (uri: string, payload: Record<string, unknown> | undefined) => Record<string, unknown> | undefined;

/** מסך מדומה: עונה לרישום, לבקשת סוקט הכפתורים ולבקשות, לפי מה שהבדיקה מגדירה. */
function fakeTv(options: { returnKey?: string; prompt?: boolean; answer?: Answer } = {}) {
  const requests: { uri: string; payload?: Record<string, unknown> }[] = [];
  const buttons: string[] = [];
  const sockets: { url: string; close(): void; closed: boolean }[] = [];
  const connectTv: ConnectTv = (target, events) => {
    const pointer = target.pathname.includes('pointer');
    const reply = (message: unknown) => queueMicrotask(() => events.message(JSON.stringify(message)));
    const socket = {
      url: target.href,
      closed: false,
      readyState: 1,
      send(text: string) {
        if (pointer) return void buttons.push(String(text));
        const message = JSON.parse(String(text));
        if (message.type === 'register') {
          if (options.prompt) return reply({ id: message.id, type: 'response', payload: { pairingType: 'PROMPT', returnValue: true } });
          return reply({ id: message.id, type: 'registered', payload: { 'client-key': options.returnKey ?? message.payload['client-key'] } });
        }
        if (message.uri.endsWith('getPointerInputSocket')) {
          return reply({ id: message.id, type: 'response', payload: { returnValue: true, socketPath: `wss://${tvIp}:3001/pointer` } });
        }
        requests.push({ uri: message.uri, payload: message.payload });
        const payload = options.answer?.(message.uri, message.payload) ?? { returnValue: true };
        reply({ id: message.id, type: 'response', payload });
      },
      close() {
        if (socket.closed) return;
        socket.closed = true;
        socket.readyState = 3;
        queueMicrotask(() => events.close());
      }
    };
    sockets.push(socket);
    queueMicrotask(() => events.open());
    return socket as unknown as ReturnType<ConnectTv>;
  };
  return { connectTv, requests, buttons, sockets };
}

function manualClock() {
  let now = 0;
  let timers: { at: number; run: () => void }[] = [];
  const clock: ClockPort = {
    after(ms, run) {
      const timer = { at: now + ms, run };
      timers.push(timer);
      return () => { timers = timers.filter((item) => item !== timer); };
    }
  };
  return {
    clock,
    now: () => now,
    advance(ms: number) {
      now += ms;
      const due = timers.filter((timer) => timer.at <= now);
      timers = timers.filter((timer) => timer.at > now);
      for (const timer of due) timer.run();
    }
  };
}

function store(paired = true) {
  const key = paired ? 'saved-key' : undefined;
  const saved: string[] = [];
  const tvs: SessionTvs = {
    find: (id) => (id === 'basement' ? { ip: tvIp, key } : undefined),
    async saveKey(ip, value) { saved.push(`${ip}:${value}`); }
  };
  return { tvs, saved };
}

let ids = 0;
function setup(tv = fakeTv(), tvs = store()) {
  const time = manualClock();
  const sessions = createSessions(tv.connectTv, tvs.tvs, { idleMs, maxPerTv: 2, clock: time.clock, now: time.now, newId: () => `s${++ids}` });
  return { tv, tvs, time, sessions };
}

test('סשן נפתח עם המפתח השמור ומריץ פקודות', async () => {
  const { tv, sessions } = setup(fakeTv({ answer: (uri) => (uri.endsWith('getVolume') ? { returnValue: true, volumeStatus: { volume: 12, muteStatus: false } } : undefined) }));
  const opened = await sessions.open('basement');
  expect(opened).toEqual({ session: expect.any(String), tv: 'basement', expiresIn: 60 });

  expect(await sessions.run(opened.session, { kind: 'toast', message: 'שלום' })).toEqual({ ok: true });
  expect(tv.requests.at(-1)).toEqual({ uri: 'ssap://system.notifications/createToast', payload: { message: 'שלום' } });
  expect(await sessions.run(opened.session, { kind: 'volume' })).toEqual({ ok: true, volume: 12, muted: false });
  await sessions.run(opened.session, { kind: 'press', name: 'HOME' });
  await sessions.run(opened.session, { kind: 'move', dx: 12, dy: -3 });
  await sessions.run(opened.session, { kind: 'click' });
  await sessions.run(opened.session, { kind: 'scroll', dx: 0, dy: 2 });
  expect(tv.buttons).toEqual([
    'type:button\nname:HOME\n\n',
    'type:move\ndx:12\ndy:-3\ndown:0\n\n',
    'type:click\n\n',
    'type:scroll\ndx:0\ndy:2\n\n',
  ]);
  expect(sessions.list()).toEqual([{ session: opened.session, tv: 'basement', openedAt: expect.any(String), idleSeconds: 0 }]);
});

test('מסך לא מוכר או לא מצומד נדחה בלי להתחבר', async () => {
  const unknown = setup();
  await expect(unknown.sessions.open('nowhere')).rejects.toMatchObject({ status: 404 });
  const unpaired = setup(fakeTv(), store(false));
  await expect(unpaired.sessions.open('basement')).rejects.toMatchObject({ status: 409 });
  expect(unknown.tv.sockets).toHaveLength(0);
  expect(unpaired.tv.sockets).toHaveLength(0);
});

test('מפתח שהמסך לא קיבל מחזיר 409 וסוגר את החיבור', async () => {
  const { tv, sessions } = setup(fakeTv({ prompt: true }));
  await expect(sessions.open('basement')).rejects.toMatchObject({ status: 409 });
  expect(tv.sockets.every((socket) => socket.closed)).toBe(true);
  expect(sessions.list()).toEqual([]);
});

test('מפתח חדש מהמסך נשמר', async () => {
  const tvs = store();
  const { sessions } = setup(fakeTv({ returnKey: 'new-key' }), tvs);
  await sessions.open('basement');
  expect(tvs.saved).toEqual([`${tvIp}:new-key`]);
});

test('יש תקרה לחיבורים לכל מסך', async () => {
  const { sessions } = setup();
  await sessions.open('basement');
  await sessions.open('basement');
  await expect(sessions.open('basement')).rejects.toMatchObject({ status: 429 });
});

test('סשן שלא השתמשו בו נסגר, ופקודה אחריו מקבלת 410', async () => {
  const { tv, sessions, time } = setup();
  const { session } = await sessions.open('basement');
  time.advance(idleMs - 1);
  await sessions.run(session, { kind: 'volumeUp' });
  time.advance(idleMs - 1);
  expect(sessions.list()).toHaveLength(1);
  time.advance(1);
  expect(sessions.list()).toEqual([]);
  expect(tv.sockets[0]!.closed).toBe(true);
  await expect(sessions.run(session, { kind: 'volumeUp' })).rejects.toMatchObject({ status: 410 });
});

test('המסך סגר את החיבור: הסשן נמחק ופקודה מקבלת 410', async () => {
  const { tv, sessions } = setup();
  const { session } = await sessions.open('basement');
  tv.sockets[0]!.close();
  await Bun.sleep(0);
  expect(sessions.list()).toEqual([]);
  await expect(sessions.run(session, { kind: 'toast', message: 'x' })).rejects.toMatchObject({ status: 410 });
});

test('סגירה מפורשת, ואחריה הסשן לא קיים', async () => {
  const { tv, sessions } = setup();
  const { session } = await sessions.open('basement');
  expect(sessions.close(session)).toBe(true);
  expect(tv.sockets.every((socket) => socket.closed)).toBe(true);
  expect(sessions.close(session)).toBe(false);
  await expect(sessions.run(session, { kind: 'volumeUp' })).rejects.toMatchObject({ status: 404 });
});

test('כיבוי המסך סוגר את הסשן גם אם המסך לא סגר את החיבור', async () => {
  const { tv, sessions } = setup();
  const { session } = await sessions.open('basement');
  expect(await sessions.run(session, { kind: 'turnOff' })).toEqual({ ok: true });
  expect(tv.requests.at(-1)?.uri).toBe('ssap://system/turnOff');
  expect(sessions.list()).toEqual([]);
  expect(tv.sockets.every((socket) => socket.closed)).toBe(true);
  await expect(sessions.run(session, { kind: 'volume' })).rejects.toMatchObject({ status: 410 });
});

test('סירוב של המסך מחזיר 502 והסשן נשאר פתוח', async () => {
  const { sessions } = setup(fakeTv({ answer: () => ({ returnValue: false, errorText: 'no such app' }) }));
  const { session } = await sessions.open('basement');
  await expect(sessions.run(session, { kind: 'launch', id: 'nope' })).rejects.toMatchObject({ status: 502 });
  expect(sessions.list()).toHaveLength(1);
});

test('נתיבי ה־HTTP: פתיחה, צילום מסך דרך הפרוקסי, שגיאות וסגירה', async () => {
  const { sessions } = setup(fakeTv({ answer: (uri) => (uri.endsWith('executeOneShot') ? { returnValue: true, imageUri: `http://${tvIp}:1234/shot.jpg` } : undefined) }));
  const app = sessionRoutes(sessions);
  const post = (path: string, body?: unknown) => app.request(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json' } });

  const opened = await post('/api/tvs/basement/sessions');
  expect(opened.status).toBe(201);
  const { session } = await opened.json();

  const shot = await post(`/api/sessions/${session}`, { action: 'screenshot' });
  expect(await shot.json()).toEqual({ ok: true, imageUri: `http://${tvIp}:1234/shot.jpg`, url: `/proxy?url=${encodeURIComponent(`http://${tvIp}:1234/shot.jpg`)}` });

  expect((await post(`/api/sessions/${session}`, { action: 'fly' })).status).toBe(400);
  expect((await post('/api/sessions/missing', { action: 'volume' })).status).toBe(404);
  expect((await post('/api/tvs/nowhere/sessions')).status).toBe(404);
  expect((await (await app.request('/api/sessions')).json()).sessions).toHaveLength(1);
  expect((await app.request(`/api/sessions/${session}`, { method: 'DELETE' })).status).toBe(200);
  expect((await app.request(`/api/sessions/${session}`, { method: 'DELETE' })).status).toBe(404);
});

test('פענוח פקודות', () => {
  expect(parseCommand({ action: 'press', name: 'HOME' })).toEqual({ kind: 'press', name: 'HOME' });
  expect(parseCommand({ action: 'media', media: 'pause' })).toEqual({ kind: 'media', action: 'pause' });
  expect(parseCommand({ action: 'setVolume', volume: 20 })).toEqual({ kind: 'setVolume', volume: 20 });
  expect(parseCommand({ action: 'call', uri: 'ssap://audio/getVolume' })).toEqual({ kind: 'call', uri: 'ssap://audio/getVolume', payload: undefined });
  expect(parseCommand({ action: 'call', uri: 'http://x' }).kind).toBe('error');
  expect(parseCommand({ action: 'press' }).kind).toBe('error');
  expect(parseCommand({ action: 'mute', mute: 'yes' }).kind).toBe('error');
  expect(parseCommand({ action: 'setVolume', volume: 101 }).kind).toBe('error');
  expect(parseCommand({ action: 'setVolume', volume: -1 }).kind).toBe('error');
  expect(parseCommand({ action: 'move', dx: 4.6, dy: -2 })).toEqual({ kind: 'move', dx: 5, dy: -2 });
  expect(parseCommand({ action: 'scroll', dx: 0, dy: 3 })).toEqual({ kind: 'scroll', dx: 0, dy: 3 });
  expect(parseCommand({ action: 'click' })).toEqual({ kind: 'click' });
  expect(parseCommand({ action: 'move', dx: 65, dy: 0 }).kind).toBe('error');
  expect(parseCommand({ action: 'move', dx: '3', dy: 0 }).kind).toBe('error');
  expect(parseCommand({ action: 'scroll', dy: 1 }).kind).toBe('error');
  expect(parseCommand({ action: 'setVolume', volume: 0 }).kind).toBe('setVolume');
  expect(parseCommand([]).kind).toBe('error');
  expect(parseCommand(undefined).kind).toBe('error');
});
