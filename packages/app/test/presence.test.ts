import { describe, expect, test } from 'bun:test';
import type { Payload, Tv as Remote } from 'lg-webos-remote/browser';
import { powerState } from '../src/presence/core/power.ts';
import { createPresence } from '../src/presence/io/tracker.ts';
import { presenceRoutes } from '../src/presence/server/routes.ts';
import type { Power } from '../src/contract/index.ts';
import type { ConnectTv } from '../src/runtime/ports.ts';
import type { Tv } from '../src/tvs/core/tvs.ts';

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const socket: ConnectTv = () => { throw new Error('unexpected socket'); };
type Connection = Pick<Remote, 'subscribe' | 'closed' | 'close'>;

describe('power mapping', () => {
  test('maps power and transitional states', () => {
    expect(powerState({ state: 'Active' })).toBe('on');
    for (const processing of ['Request Power Off Logo', 'Request Active Standby', 'Request Suspend', 'Prepare Suspend']) expect(powerState({ state: 'Active', processing })).toBe('standby');
    for (const state of ['Active Standby', 'Power Off', 'Suspend']) expect(powerState({ state })).toBe('standby');
    expect(powerState({ state: 'Screen Off' })).toBe('screenOff');
    expect(powerState({ state: 'Active', processing: 'Other' })).toBe('unknown');
    expect(powerState({ state: 'other' })).toBe('unknown');
  });
});

test('no connection without key, including a key removed during a probe', async () => {
  let list: Tv[] = [{ name: 'test', ip: '192.0.2.1', 'client-key': 'key' }];
  let finish!: (open: boolean) => void;
  let calls = 0;
  const tracker = createPresence(() => list, () => new Promise(resolve => { finish = resolve; }), socket, { connect: async () => { calls++; throw Error(); } });
  list = [{ name: 'test', ip: '192.0.2.1' }];
  finish(true);
  await tick();
  finish(true);
  await tick();
  expect(calls).toBe(0);
  expect(tracker.get('test')).toMatchObject({ state: 'on', paired: false });
  tracker.close();
});

test('tracks updates and closes the owned connection', async () => {
  let listener!: (payload: Payload) => void;
  let closed = 0;
  let resolveClosed!: () => void;
  const connection: Connection = {
    closed: new Promise<void>((resolve) => { resolveClosed = resolve; }),
    close() { closed++; resolveClosed(); },
    async subscribe(_uri, _payload, next) {
      listener = next;
      return { first: { state: 'Active' }, unsubscribe() {} };
    }
  };
  const tracker = createPresence(() => [{ name: 'test', ip: '192.0.2.1', 'client-key': 'key' }], async () => true, socket, { connect: async () => connection });
  await tick();
  expect(tracker.get('test')?.state).toBe('on');
  listener({ state: 'Active', processing: 'Request Power Off' });
  expect(tracker.get('test')?.state).toBe('standby');
  tracker.close();
  expect(closed).toBe(1);
});

test('real library registers with the saved key, subscribes, and closes its socket', async () => {
  const messages: { id: string; type: string; uri?: string; payload?: Payload }[] = [];
  let isClosed = false;
  const connectTv: ConnectTv = (_target, events) => {
    const reply = (data: object) => queueMicrotask(() => events.message(JSON.stringify(data)));
    const socket = { readyState: 1, send(text: string) {
      const message = JSON.parse(text); messages.push(message);
      if (message.type === 'register') reply({ id: message.id, type: 'registered', payload: { 'client-key': message.payload?.['client-key'] } });
      if (message.uri?.endsWith('getPointerInputSocket')) reply({ id: message.id, type: 'response', payload: { returnValue: true, socketPath: 'wss://192.0.2.1:3001/pointer' } });
      if (message.type === 'subscribe') reply({ id: message.id, type: 'response', payload: { returnValue: true, subscribed: true, state: 'Active' } });
    }, close() { isClosed = true; events.close(); } };
    queueMicrotask(() => events.open());
    return socket;
  };
  const tracker = createPresence(() => [{ name: 'test', ip: '192.0.2.1', 'client-key': 'key' }], async () => true, connectTv);
  await tick();
  expect(messages.find(message => message.type === 'register')?.payload?.['client-key']).toBe('key');
  expect(messages.find(message => message.type === 'subscribe')?.uri).toContain('getPowerState');
  expect(tracker.get('test')?.state).toBe('on');
  tracker.close();
  expect(isClosed).toBe(true);
});

test('a connection resolving after shutdown is closed', async () => {
  let finish!: (value: Connection) => void;
  let closed = 0;
  const tracker = createPresence(() => [{ name: 'test', ip: '192.0.2.1', 'client-key': 'key' }], async () => true, socket, { connect: () => new Promise(resolve => { finish = resolve; }) });
  await tick();
  tracker.close();
  finish({ closed: new Promise(() => {}), close() { closed++; }, subscribe() { throw Error('unexpected'); } });
  await tick();
  expect(closed).toBe(1);
});

test('confirms port loss even when the TV never closes its subscription', async () => {
  const replies = [true, false, true, false, false];
  let probes = 0;
  let connections = 0;
  let closed = 0;
  const tracker = createPresence(
    () => [{ name: 'test', ip: '192.0.2.1', 'client-key': 'key' }],
    async () => replies[probes++] ?? false,
    socket,
    {
      interval: 5,
      connect: async () => {
        connections++;
        return {
          closed: new Promise(() => {}),
          close() { closed++; },
          async subscribe() {
            return { first: { state: 'Active Standby' }, unsubscribe() {} };
          }
        };
      }
    }
  );
  try {
    const observed = await new Promise<{ states: string[]; probes: number }>((resolve) => {
      const states: string[] = [];
      tracker.subscribe(({ state }) => {
        states.push(state);
        if (state === 'off') resolve({ states, probes });
      });
    });
    expect(observed).toEqual({ states: ['standby', 'off'], probes: 5 });
    expect(connections).toBe(1);
    expect(closed).toBe(1);
  } finally {
    tracker.close();
  }
});

test('power SSE sends snapshots and updates and unsubscribes when the body is cancelled', async () => {
  const initial = { id: 'test', state: 'on', paired: true, since: '2026-01-01T00:00:00.000Z' } satisfies Power & { id: string };
  let send: ((power: Power & { id: string }) => void) | undefined;
  const routes = presenceRoutes(() => [initial], (listener) => {
    send = listener;
    return () => { send = undefined; };
  });
  const response = await routes.request('/api/tvs/events');
  expect(response.headers.get('content-type')).toBe('text/event-stream');
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  try {
    expect(decoder.decode((await reader.read()).value)).toContain('"state":"on"');
    send?.({ ...initial, state: 'standby' });
    expect(decoder.decode((await reader.read()).value)).toContain('"state":"standby"');
  } finally {
    await reader.cancel();
  }
  expect(send).toBeUndefined();
});
