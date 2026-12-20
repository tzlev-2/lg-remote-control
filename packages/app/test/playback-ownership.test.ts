import { expect, test } from 'bun:test';
import fc from 'fast-check';
import { holdCommand, playbackFixture, url } from './playback-fixture.ts';
import { settle } from './fake.ts';

const setup = async (count = 1) => (await playbackFixture(count)).screens;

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
  const b = one.select('B', 'A');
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
  expect(one.events.filter(({ action }) => action === 'Play').map(({ owner, currentUrl }) => [owner, currentUrl]))
    .toEqual([['A', url('A')], ['B', url('A')], ['C', url('C')]]);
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

for (const action of ['SetAVTransportURI', 'Play'] as const) {
  for (const outcome of ['success', 'failure'] as const) {
    for (const successors of ['', 'B', 'BC']) {
      test(`late ${action} ${outcome} with ${successors || 'explicit cancellation'}`, async () => {
        const [net] = await setup();
        const { select, tv, session, clock, events } = net;
        const gate = holdCommand(net, 'A', action);
        const pending = [select('A', 'same')];
        try {
          await settle();
          expect(gate.reached()).toBe(true);
          if (!successors) session.cancel();
          for (const owner of successors) {
            pending.push(select(owner, 'same'));
            await settle();
          }
          expect(events.map(({ action }) => action))
            .toEqual(action === 'Play' ? ['SetAVTransportURI', 'Play'] : ['SetAVTransportURI']);
          gate.respond(outcome);
          await clock.advance(3000);
          const expected = [...successors].map((_, i) => i === successors.length - 1 ? 'done' : 'cancelled');
          expect((await Promise.all(pending)).map(({ stage }) => stage)).toEqual(['cancelled', ...expected]);
          const last = successors.at(-1);
          const continuation = last ? [['SetAVTransportURI', last], ['Play', last]] : [['Stop', 'A']];
          expect(events.map(({ action, owner }) => [action, owner])).toEqual([
            ['SetAVTransportURI', 'A'], ...(action === 'Play' ? [['Play', 'A']] : []), ...continuation
          ]);
          expect(tv).toMatchObject({ state: last ? 'PLAYING' : 'STOPPED', url: url('same') });
          expect(session.view()).toMatchObject(last
            ? { stage: 'done', phase: 'playing', entries: [{ title: last }], error: undefined }
            : { stage: 'cancelled', phase: 'idle' });
        } finally {
          gate.respond('failure');
          session.close();
          await clock.advance(3000);
          expect(clock.pending()).toBe(0);
        }
      });
    }
  }
}

test('replacement waits for an already dispatched explicit Stop on the same renderer', async () => {
  const [one, two] = await setup(2);
  const play = holdCommand(one, 'A', 'Play');
  const stop = holdCommand(one, 'A', 'Stop');
  try {
    const a = one.select('A');
    await settle();
    expect(play.reached()).toBe(true);
    one.session.cancel();
    play.respond('success');
    await settle();
    expect(stop.reached()).toBe(true);
    const b = one.select('B');
    await settle();
    expect(one.events.map(({ action, owner }) => [action, owner])).toEqual([
      ['SetAVTransportURI', 'A'], ['Play', 'A'], ['Stop', 'A']
    ]);
    expect(await two.select('D')).toMatchObject({ stage: 'done' });
    expect(two.tv.state).toBe('PLAYING');
    stop.respond('success');
    await one.clock.advance(3000);
    expect((await Promise.all([a, b])).map(({ stage }) => stage)).toEqual(['cancelled', 'done']);
    expect(one.tv).toMatchObject({ state: 'PLAYING', url: url('B') });
    expect(one.session.view()).toMatchObject({ stage: 'done', phase: 'playing', entries: [{ title: 'B' }] });
  } finally {
    play.respond('failure');
    stop.respond('failure');
    for (const screen of [one, two]) {
      screen.session.close();
      await screen.clock.advance(0);
      expect(screen.clock.pending()).toBe(0);
    }
  }
});

test('a dispatched Play with no reply keeps its replacement pending only on that renderer', async () => {
  const [one, two] = await setup(2);
  const gate = holdCommand(one, 'A', 'Play');
  try {
    let aSettled = false;
    let bSettled = false;
    const a = one.select('A').finally(() => { aSettled = true; });
    await settle();
    expect(gate.reached()).toBe(true);
    const b = one.select('B').finally(() => { bSettled = true; });
    await one.clock.advance(60_000);
    expect([aSettled, bSettled]).toEqual([false, false]);
    expect(one.events.filter(({ action }) => action === 'Play').map(({ owner }) => owner)).toEqual(['A']);
    expect(await two.select('D')).toMatchObject({ stage: 'done' });
    gate.respond('failure');
    await one.clock.advance(3000);
    expect((await Promise.all([a, b])).map(({ stage }) => stage)).toEqual(['cancelled', 'done']);
    expect(one.tv.url).toBe(url('B'));
  } finally {
    gate.respond('failure');
    for (const screen of [one, two]) {
      screen.session.close();
      await screen.clock.advance(0);
      expect(screen.clock.pending()).toBe(0);
    }
  }
});
