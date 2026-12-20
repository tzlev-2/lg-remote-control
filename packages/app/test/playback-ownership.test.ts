import { expect, test } from 'bun:test';
import fc from 'fast-check';
import { decideLoad } from '../src/playback/core/actions.ts';
import { createPlayers } from '../src/playback/io/players.ts';
import { fakeNetwork, settle, TV } from './fake.ts';

const url = (song: string) => `http://media.example/${song}.mp3`;

async function renderer() {
  const net = fakeNetwork();
  const device = await net.dlna.connect(TV);
  const commands: string[] = [];
  const loads = new Map<AbortSignal, string>();
  const http = net.ports.http;
  net.ports.http = async (request) => {
    // Match fetch: an already cancelled request never reaches the renderer.
    request.signal?.throwIfAborted();
    const action = /#(\w+)"/.exec(request.headers?.SOAPAction ?? '')?.[1];
    if (action === 'Play' || action === 'Stop') {
      // The TV may already show B when a command from A reaches it.
      const source = request.signal && loads.get(request.signal);
      commands.push(action + ' ' + (source ?? net.tv.url));
    }
    const response = await http(request);
    if (action === 'SetAVTransportURI' && request.signal) loads.set(request.signal, net.tv.url);
    return response;
  };
  return { ...net, device, commands };
}

async function setup(count = 1) {
  const screens = await Promise.all(Array.from({ length: count }, renderer));
  const watcher = { devices: new Map(), search: async () => {}, close: async () => {} };
  const players = createPlayers((id) => ({ name: id, ip: screens[+id]!.device.address, udn: id }),
    watcher, null, (id) => screens[+id]!.device);
  return screens.map((net, i) => {
    const session = players.session(String(i))!;
    function select(song: string) {
      const decision = decideLoad(
        { kind: 'load', action: 'play', server: 'nas', folder: '0', item: song, next: false },
        [{ id: song, parentId: '0', title: song, kind: 'audio',
          resources: [{ url: url(song), mime: 'audio/mpeg', protocolInfo: 'http-get:*:audio/mpeg:*' }] }],
        session.player?.state.phase, session.play.stage);
      if (decision.kind !== 'start') throw new Error('Expected playback');
      return session.start(decision.items, decision.first);
    }
    return { ...net, session, select };
  });
}

// With equal deadlines, fakeClock delivers the timer registered first.
for (const [ms, selectionFirst] of [[599, true], [600, true], [600, false], [601, false]] as const) {
  test(`selection at ${ms} ms, ${selectionFirst ? 'selection' : 'retry'} first`, async () => {
    const [{ tv, clock, session, select, commands }] = await setup();
    tv.refuseOnce = 1;
    const replace = () => clock.sleep(ms).then(() => select('B'));
    const early = selectionFirst ? replace() : undefined;
    const first = select('A');
    await settle();
    expect(commands).toEqual(['Play ' + url('A')]);
    const second = early ?? replace();
    await clock.advance(3000);
    expect((await first).stage).toBe(selectionFirst ? 'cancelled' : 'done');
    expect((await second).stage).toBe('done');
    expect(tv.log).toEqual(['set ' + url('A'), 'set ' + url('B')]);
    expect(commands).toEqual((selectionFirst ? ['A', 'B'] : ['A', 'A', 'B']).map((id) => 'Play ' + url(id)));
    expect(tv).toMatchObject({ state: 'PLAYING', url: url('B') });
    expect(session.view()).toMatchObject({ stage: 'done', phase: 'playing', entries: [{ title: 'B' }] });
    await session.player!.stop();
    expect(commands.at(-1)).toBe('Stop ' + url('B'));
    expect(tv.state).toBe('STOPPED');
    session.player!.close();
  });
}

test('replacing two retries, including the same URL, does not delay a different TV', async () => {
  const [one, two] = await setup(2);
  one.tv.refuseOnce = 2;
  const a = one.select('A');
  await settle();
  const b = one.select('A');
  await settle();
  expect(await two.select('D')).toMatchObject({ stage: 'done' });
  expect(two.tv.state).toBe('PLAYING');
  const c = one.select('C');
  await settle();
  expect(one.tv.state).toBe('PLAYING');
  await one.clock.advance(3000);
  expect((await Promise.all([a, b, c])).map(s => s.stage)).toEqual(['cancelled', 'cancelled', 'done']);
  expect(one.commands).toEqual(['A', 'A', 'C'].map((song) => 'Play ' + url(song)));
  expect(two.commands).toEqual(['Play ' + url('D')]);
  for (const screen of [one, two]) screen.session.player!.close();
});

test('cancelling without a replacement stops the owner without retrying', async () => {
  const [{ select, tv, commands, session, clock }] = await setup();
  tv.refuseOnce = 1;
  const pending = select('A');
  await settle();
  session.cancel();
  await clock.advance(2000);
  expect((await pending).stage).toBe('cancelled');
  expect(commands).toEqual(['Play ' + url('A'), 'Stop ' + url('A')]);
  expect(tv.state).toBe('STOPPED');
  expect(session.view()).toMatchObject({ stage: 'cancelled', phase: 'idle' });
  expect(session.error).toBeUndefined();
});

test('only the final selection survives a series of replacements during retries', async () => {
  await fc.assert(fc.asyncProperty(
    fc.array(fc.constantFrom('A', 'B', 'C'), { minLength: 2, maxLength: 6 }),
    async (songs) => {
      const [{ select, tv, commands, session, clock }] = await setup();
      tv.refuseOnce = songs.length - 1;
      const requests = [];
      try {
        for (const song of songs) {
          requests.push(select(song));
          await settle();
        }
        await clock.advance(3000);
        const results = await Promise.all(requests);
        expect(results.map((result) => result.stage)).toEqual(
          songs.map((_, i) => i === songs.length - 1 ? 'done' : 'cancelled')
        );
        expect(commands).toEqual(songs.map((song) => 'Play ' + url(song)));
        const last = songs.at(-1)!;
        expect(tv).toMatchObject({ state: 'PLAYING', url: url(last) });
        expect(session.view()).toMatchObject({ stage: 'done', phase: 'playing', entries: [{ title: last }] });
      } finally {
        session.player?.close();
      }
    }
  ), { numRuns: 30, examples: [[['A', 'B', 'C']], [['A', 'A']]] });
});

test.each(['success', 'failure'])('late Set %s cannot issue commands or overwrite the new result', async (outcome) => {
  const [{ select, tv, commands, session, clock, ports }] = await setup();
  const gate = Promise.withResolvers<void>();
  const http = ports.http;
  ports.http = async (request) => {
    const answer = await http(request);
    if (request.body?.includes(url('A'))) {
      await gate.promise;
      if (outcome === 'failure') throw new Error('Late failure');
    }
    return answer;
  };
  const a = select('A');
  await settle();
  expect(tv.log).toEqual(['set ' + url('A')]);
  const b = select('B');
  await settle();
  expect(tv.log).toEqual(['set ' + url('A')]);
  gate.resolve();
  await clock.advance(2000);
  expect((await a).stage).toBe('cancelled');
  expect((await b).stage).toBe('done');
  expect(commands).toEqual(['Play ' + url('B')]);
  expect(tv).toMatchObject({ state: 'PLAYING', url: url('B') });
  expect(session.view()).toMatchObject({ stage: 'done', phase: 'playing', error: undefined });
  session.player!.close();
});
