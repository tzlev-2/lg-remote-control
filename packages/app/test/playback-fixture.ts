import { AsyncLocalStorage } from 'node:async_hooks';
import type { Power } from '../src/power/ports.ts';
import type { LibraryItem } from '../src/playback/core/actions.ts';
import { createPlayers } from '../src/playback/io/players.ts';
import type { Tv } from '../src/tvs/index.ts';
import { fakeNetwork, TV } from './fake.ts';

export const url = (song: string) => `http://media.example/${song}.mp3`;

export function replyGate() {
  const reply = Promise.withResolvers<'success' | 'failure'>();
  return {
    respond: reply.resolve,
    async wait() {
      if (await reply.promise === 'failure') throw new Error('Delayed refusal');
    }
  };
}

async function renderer() {
  const net = fakeNetwork();
  const device = await net.dlna.connect(TV);
  const request = new AsyncLocalStorage<string>();
  const commands: string[] = [];
  const events: { action: string; owner: string; currentUrl: string; at: number }[] = [];
  const http = net.ports.http;
  net.ports.http = (call) => {
    call.signal?.throwIfAborted();
    const action = /#(\w+)"/.exec(call.headers?.SOAPAction ?? '')?.[1];
    if (action === 'SetAVTransportURI' || action === 'Play' || action === 'Stop') {
      const owner = request.getStore() ?? 'operator';
      events.push({ action, owner, currentUrl: net.tv.url, at: net.clock.now() });
      if (action !== 'SetAVTransportURI') commands.push(`${action} ${net.tv.url}`);
    }
    return http(call);
  };
  return { ...net, device, request, commands, events };
}

export async function playbackFixture(count = 1, power: Power | null = null) {
  const screens = await Promise.all(Array.from({ length: count }, renderer));
  const records = screens.map(({ device }, id): Tv => ({ name: String(id), ip: device.address, udn: String(id) }));
  if (power) records[0]!['mac-address'] = '02:00:00:00:00:01';
  const devices = new Map(screens.map(({ device }, id) => [String(id), device]));
  const watcher = { devices, search: async () => {}, close: async () => {} };
  const players = createPlayers((id) => records[+id], watcher, power, (id) => devices.get(id));
  return {
    records, devices, watcher, players,
    screens: screens.map((net, i) => {
      const session = players.session(String(i))!;
      const select = (owner: string, song = owner, target = session) => {
        const item: LibraryItem = {
          id: owner, parentId: '0', title: owner, kind: 'audio', server: 'nas', item: owner,
          resources: [{ url: url(song), mime: 'audio/mpeg', protocolInfo: 'http-get:*:audio/mpeg:*' }]
        };
        return net.request.run(owner, () => target.start([item], 0));
      };
      return { ...net, session, select, id: String(i) };
    })
  };
}

export function holdCommand(
  net: Awaited<ReturnType<typeof renderer>>,
  owner: string,
  action: 'SetAVTransportURI' | 'Play' | 'Stop'
) {
  const gate = replyGate();
  const http = net.ports.http;
  let reached = false;
  net.ports.http = async (call) => {
    const response = await http(call);
    if (!reached && net.request.getStore() === owner && call.headers?.SOAPAction?.endsWith(`#${action}"`)) {
      reached = true;
      await gate.wait();
    }
    return response;
  };
  return { ...gate, reached: () => reached };
}
