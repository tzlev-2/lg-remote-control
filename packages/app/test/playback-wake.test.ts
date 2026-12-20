import { expect, spyOn, test } from 'bun:test';
import * as timers from 'node:timers/promises';
import { fakeClock, settle } from './fake.ts';
import { playbackFixture, replyGate, url } from './playback-fixture.ts';

type Fixture = Awaited<ReturnType<typeof playbackFixture>>;
type WakeFixture = Fixture & {
  clock: ReturnType<typeof fakeClock>;
  power: { isAwake(): Promise<boolean>; wake(): Promise<void> };
  finish: (() => void)[];
};

async function withWakeClock(run: (fixture: WakeFixture) => Promise<void>) {
  const clock = fakeClock();
  const power = { isAwake: async () => true, wake: async () => {} };
  const fixture = await playbackFixture(2, power);
  const finish: (() => void)[] = [];
  const now = spyOn(Date, 'now').mockImplementation(clock.now);
  const sleep = spyOn(timers, 'setTimeout').mockImplementation(async <T>(ms = 0, value?: T): Promise<T> => {
    await clock.sleep(ms);
    return value as T;
  });
  const sessions = new Set(fixture.screens.map(({ session }) => session));
  const openSession = fixture.players.session;
  fixture.players.session = (id) => {
    const session = openSession(id);
    if (session) sessions.add(session);
    return session;
  };
  try {
    await run({ ...fixture, power, clock, finish });
  } finally {
    try {
      for (const session of sessions) session.close();
      for (const release of finish) release();
      await clock.advance(1000);
      for (const screen of fixture.screens) {
        await screen.clock.advance(0);
        expect(screen.clock.pending()).toBe(0);
      }
      expect(clock.pending()).toBe(0);
    } finally {
      sleep.mockRestore();
      now.mockRestore();
    }
  }
}

test('an awake screen skips wake, and a screen without a MAC skips both power operations', async () => {
  await withWakeClock(async ({ screens, power, records }) => {
    const [one, two] = screens;
    const powerCalls: string[] = [];
    power.isAwake = async () => { powerCalls.push('check'); return true; };
    power.wake = async () => { powerCalls.push('wake'); };
    expect(records[1]!['mac-address']).toBeUndefined();
    expect(await one.select('A')).toMatchObject({ stage: 'done' });
    expect(await two.select('B')).toMatchObject({ stage: 'done' });
    expect(powerCalls).toEqual(['check']);
    expect(one.tv.url).toBe(url('A'));
    expect(two.tv.url).toBe(url('B'));
  });
});

for (const limit of ['probe', 'discovery', 'wake'] as const) {
  for (const [label, offset, first] of [
    ['one millisecond before', -1, true],
    ['at the deadline, readiness first', 0, true],
    ['at the deadline, poll first', 0, false],
    ['one millisecond after', 1, false]
  ] as const) {
    test(`${limit}: ${label}`, async () => {
      await withWakeClock(async ({ screens: [net], power, clock, devices, watcher, records }) => {
        let ready = false;
        let wakes = 0;
        const probes: number[] = [];
        const searches: number[] = [];
        const statuses: number[] = [];
        const duration = { probe: 2000, discovery: 45_000, wake: 60_000 }[limit];
        const start = limit === 'wake' ? 2000 : 0;
        power.isAwake = async () => { probes.push(clock.now()); return ready; };
        power.wake = async () => {
          wakes++;
          if (limit === 'probe') throw new Error('Wake unavailable');
        };
        watcher.search = async () => { searches.push(clock.now()); };
        const status = net.device.status.bind(net.device);
        net.device.status = (options) => { statuses.push(clock.now()); return status(options); };
        if (limit === 'discovery') {
          delete records[0]!['mac-address'];
          devices.delete(net.id);
        }
        const becomeReady = () => clock.sleep(start + duration + offset - clock.now()).then(() => {
          ready = true;
          if (limit === 'discovery') devices.set(net.id, net.device);
        });
        let readiness = first ? becomeReady() : undefined;
        const result = net.select('A');
        await clock.advance(start + duration - 1000);
        readiness ??= becomeReady();
        await clock.advance(1001);
        await readiness;
        expect(await result).toEqual(first
          ? { stage: 'done', woke: limit === 'wake' }
          : { stage: 'failed', woke: limit !== 'discovery', failure: limit === 'discovery' ? 'noPlayer' : 'noWake' });
        expect(wakes).toBe(limit === 'wake' || (limit === 'probe' && !first) ? 1 : 0);
        expect(net.events.filter(({ action }) => action === 'Play').map(({ owner }) => owner))
          .toEqual(first ? ['A'] : []);
        if (limit === 'discovery') {
          expect(searches).toEqual(Array.from({ length: 9 }, (_, i) => i * 5000));
          expect(statuses).toEqual(first ? [45_000] : []);
        } else {
          expect(probes.at(-1)).toBe(start + duration);
        }
      });
    });
  }
}

test('an answering probe still needs a renderer that answers status after rediscovery', async () => {
  await withWakeClock(async ({ screens: [net], power, clock, watcher }) => {
    let wake = 0;
    let searches = 0;
    net.tv.dead = true;
    power.wake = async () => { wake++; };
    watcher.search = async () => { searches++; };
    const result = net.select('A');
    await clock.advance(45_000);
    expect(wake).toBe(1);
    expect(net.session.view().stage).toBe('finding');
    net.tv.dead = false;
    await clock.advance(1000);
    expect(await result).toEqual({ stage: 'done', woke: true });
    expect(searches).toBe(10);
    expect(net.tv.url).toBe(url('A'));
  });
});

test('a renderer that keeps refusing status fails discovery at the deadline', async () => {
  await withWakeClock(async ({ screens: [net], records, power, watcher, clock }) => {
    delete records[0]!['mac-address'];
    power.wake = async () => { throw new Error('Wake is unavailable without a MAC'); };
    net.tv.dead = true;
    const searchAt: number[] = [];
    watcher.search = async () => { searchAt.push(clock.now()); };
    const result = net.select('A');
    await clock.advance(44_999);
    expect(net.session.view().stage).toBe('finding');
    await clock.advance(1);
    expect(await result).toEqual({ stage: 'failed', woke: false, failure: 'noPlayer' });
    expect(searchAt).toEqual(Array.from({ length: 9 }, (_, i) => i * 5000));
    expect(net.events).toEqual([]);
  });
});

for (const phase of ['isAwake', 'wake', 'wakeProbe', 'status', 'prepare'] as const) {
  for (const retire of ['cancel', 'replace'] as const) {
    test(`${retire} while ${phase} is awaiting a reply`, async () => {
      await withWakeClock(async ({ screens: [net, other], power, clock, finish }) => {
        const gate = replyGate();
        finish.push(() => gate.respond('failure'));
        const reached: string[] = [];
        const wait = async (label: string) => {
          if (net.request.getStore() === 'A') {
            reached.push(label);
            await gate.wait();
          }
        };
        let woke = false;
        power.isAwake = async () => {
          if (phase === 'isAwake') await wait('isAwake');
          if (phase === 'wakeProbe' && woke) await wait('wakeProbe');
          const waking = phase === 'wake' || phase === 'wakeProbe';
          return !waking || woke || net.request.getStore() !== 'A';
        };
        power.wake = async () => {
          if (phase === 'wake') await wait('wake');
          woke = true;
        };
        const status = net.device.status.bind(net.device);
        net.device.status = async (options) => {
          const answer = await status(options);
          if (phase === 'status') await wait('status');
          return answer;
        };
        const prepare = net.device.prepare.bind(net.device);
        net.device.prepare = async (media, options) => {
          if (phase === 'prepare') await wait('prepare');
          return prepare(media, options);
        };
        const a = net.select('A');
        await clock.advance(phase === 'wake' || phase === 'wakeProbe' ? 2000 : 0);
        expect(reached).toEqual([phase]);
        if (retire === 'cancel') net.session.cancel();
        const b = retire === 'replace' ? net.select('B') : undefined;
        expect(await other.select('D')).toMatchObject({ stage: 'done' });
        // The outstanding status can have reached the device before cancellation.
        gate.respond('success');
        await clock.advance(1000);
        expect(await a).toMatchObject({ stage: 'cancelled' });
        if (b) expect(await b).toMatchObject({ stage: 'done' });
        expect(net.events.map(({ owner }) => owner)).toEqual(b ? ['B', 'B'] : []);
        expect(net.session.view().stage).toBe(b ? 'done' : 'cancelled');
        expect(other.tv.url).toBe(url('D'));
      });
    });
  }
}

test('changing renderer identity closes its old session while status is in flight', async () => {
  await withWakeClock(async ({ screens: [one, two], records, players, clock, finish }) => {
    const status = one.device.status.bind(one.device);
    const gate = replyGate();
    finish.push(() => gate.respond('success'));
    let reached = false;
    one.device.status = async (options) => {
      const answer = await status(options);
      reached = true;
      await gate.wait();
      return answer;
    };
    const a = one.select('A');
    await settle();
    expect(reached).toBe(true);
    records[0] = { ...records[0]!, udn: two.id };
    const replacement = players.session(one.id)!;
    expect(replacement).not.toBe(one.session);
    expect(await two.select('B', 'B', replacement)).toMatchObject({ stage: 'done' });
    gate.respond('success');
    await clock.advance(0);
    expect(await a).toMatchObject({ stage: 'cancelled' });
    expect(one.events).toEqual([]);
    expect(two.tv.url).toBe(url('B'));
  });
});

for (const retire of ['cancel', 'replace'] as const) {
  for (const reply of ['failure', 'success'] as const) {
    test(`late status ${reply} after ${retire} does not restart discovery`, async () => {
      await withWakeClock(async ({ screens: [net, other], watcher, power, clock, finish }) => {
        const gate = replyGate();
        finish.push(() => gate.respond('failure'));
        const searches: (string | undefined)[] = [];
        let entered = false;
        const status = net.device.status.bind(net.device);
        net.device.status = async (options) => {
          if (net.request.getStore() !== 'A') return status(options);
          const answer = await status(options);
          entered = true;
          await gate.wait();
          return answer;
        };
        watcher.search = async () => { searches.push(net.request.getStore()); };
        power.wake = async () => { throw new Error('Unexpected wake'); };
        let result: Awaited<ReturnType<typeof net.select>> | undefined;
        const pending = net.select('A').then((state) => { result = state; });
        await settle();
        expect(entered).toBe(true);

        if (retire === 'cancel') net.session.cancel();
        else expect(await net.select('B')).toMatchObject({ stage: 'done' });
        expect(await other.select('D')).toMatchObject({ stage: 'done' });
        const view = net.session.view();
        gate.respond(reply);
        await settle();

        expect({ searches, timers: clock.pending(), result }).toEqual({
          searches: [], timers: 0, result: { stage: 'cancelled', woke: false }
        });
        await pending;
        if (retire === 'replace') expect(net.session.view()).toEqual(view);
        else expect(net.session.view().stage).toBe('cancelled');
        expect(net.events.map(({ owner }) => owner)).toEqual(retire === 'replace' ? ['B', 'B'] : []);
        expect(other.tv.url).toBe(url('D'));
      });
    });
  }
}

for (const phase of ['initial', 'after wake'] as const) {
  for (const awake of [false, true]) {
    test(`late ${awake} probe ${phase} settles cancellation without another poll`, async () => {
      await withWakeClock(async ({ screens: [net], watcher, power, clock, finish }) => {
        const reply = Promise.withResolvers<boolean>();
        finish.push(() => reply.resolve(false));
        let probes = 0;
        let wakes = 0;
        let searches = 0;
        power.isAwake = async () => {
          probes++;
          return phase === 'initial' || wakes > 0 ? reply.promise : false;
        };
        power.wake = async () => { wakes++; };
        watcher.search = async () => { searches++; };
        let result: Awaited<ReturnType<typeof net.select>> | undefined;
        const pending = net.select('A').then((state) => { result = state; });
        if (phase === 'initial') await settle();
        else await clock.advance(2000);
        expect(probes).toBe(phase === 'initial' ? 1 : 4);
        net.session.cancel();
        await settle();
        expect(result).toBeUndefined();
        expect(clock.pending()).toBe(0);
        reply.resolve(awake);
        await settle();

        expect({ timers: clock.pending(), searches, result }).toEqual({
          timers: 0, searches: 0, result: { stage: 'cancelled', woke: phase === 'after wake' }
        });
        await pending;
        expect(wakes).toBe(phase === 'initial' ? 0 : 1);
        expect(net.events).toEqual([]);
      });
    });
  }
}
