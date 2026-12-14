import { createRemote, PairingError, type Tv as Remote } from 'lg-webos-remote/browser';
import type { ConnectTv, Runtime } from '../../runtime/ports.ts';
import type { Tv } from '../../tvs/index.ts';
import { systemClock, webosPort } from '../../remote/index.ts';
import { powerState } from '../core/power.ts';
import type { Power, PowerState } from '../../contract/index.ts';

const URI = 'ssap://com.webos.service.tvpower/power/getPowerState';
const INTERVAL = 5000;
const PROBE_TIMEOUT = 1000;
const MISSED_PROBES = 2;

type Connection = Pick<Remote, 'subscribe' | 'closed' | 'close'>;
type Connect = (ip: string, key: string, signal: AbortSignal) => Promise<Connection>;
type Event = Power & { id: string };

interface Entry {
  ip: string;
  key?: string;
  power: Power;
  controller: AbortController;
  missedProbes: number;
  remote?: Connection;
  timer?: ReturnType<typeof setTimeout>;
}

/** Each entry owns its socket, pending connection, and next probe. */
export function createPresence(
  tvs: () => Tv[],
  probe: Runtime['probeTcp'],
  connectTv: ConnectTv,
  { interval = INTERVAL, connect: connectOverride }: { interval?: number; connect?: Connect } = {}
) {
  const connectRemote = createRemote({ webSocket: webosPort(connectTv), clock: systemClock });
  const connect: Connect = connectOverride ?? ((ip, key, signal) => connectRemote(ip, {
    key,
    signal,
    onPrompt: () => { throw new PairingError('On-screen approval is not permitted'); }
  }));
  const entries = new Map<string, Entry>();
  const listeners = new Set<(event: Event) => void>();
  let stopped = false;

  function update(id: string, entry: Entry, state: PowerState) {
    if (entry.power.state === state) return;
    entry.power = { ...entry.power, state, since: new Date().toISOString() };
    for (const listener of listeners) listener({ id, ...entry.power });
  }

  function dispose(entry: Entry) {
    entry.controller.abort();
    clearTimeout(entry.timer);
    entry.remote?.close();
  }

  function current(id: string, entry: Entry) {
    return !stopped && entries.get(id) === entry && !entry.controller.signal.aborted;
  }

  function schedule(id: string, entry: Entry) {
    if (current(id, entry) && entry.timer === undefined) {
      entry.timer = setTimeout(() => void poll(id, entry), interval);
    }
  }

  async function poll(id: string, entry: Entry) {
    entry.timer = undefined;
    try {
      const open = await probe(entry.ip, 3001, PROBE_TIMEOUT, entry.controller.signal);
      // Re-read the store after probing so a removed or changed key cannot be used.
      sync();
      if (!current(id, entry)) return;
      if (entry.remote) {
        entry.missedProbes = open ? 0 : entry.missedProbes + 1;
        // A sleeping TV can disappear without closing its existing TCP sockets.
        if (entry.missedProbes >= MISSED_PROBES) {
          const remote = entry.remote;
          entry.remote = undefined;
          remote.close();
          update(id, entry, 'off');
        }
        return;
      }
      if (!open || !entry.key) {
        update(id, entry, open ? 'on' : 'off');
        return;
      }

      const remote = await connect(entry.ip, entry.key, entry.controller.signal);
      sync();
      if (!current(id, entry)) {
        remote.close();
        return;
      }
      entry.remote = remote;
      entry.missedProbes = 0;
      void remote.closed.then(() => {
        if (entry.remote !== remote) return;
        entry.remote = undefined;
      });

      let updated = false;
      const subscription = await remote.subscribe(URI, undefined, (payload) => {
        if (!current(id, entry) || entry.remote !== remote) return;
        updated = true;
        update(id, entry, powerState(payload));
      });
      if (!current(id, entry) || entry.remote !== remote) {
        subscription.unsubscribe();
        return;
      }
      if (!updated) update(id, entry, powerState(subscription.first));
    } catch {
      if (!current(id, entry)) return;
      const remote = entry.remote;
      entry.remote = undefined;
      remote?.close();
    } finally {
      schedule(id, entry);
    }
  }

  function sync() {
    if (stopped) return;
    const list = new Map(tvs().map((tv) => [tv.name, tv]));
    for (const [id, entry] of entries) {
      const tv = list.get(id);
      if (tv?.ip === entry.ip && tv['client-key'] === entry.key) continue;
      dispose(entry);
      entries.delete(id);
    }
    for (const [id, tv] of list) {
      if (entries.has(id)) continue;
      const key = tv['client-key'];
      const entry: Entry = {
        ip: tv.ip,
        key,
        power: { state: 'unknown', since: new Date().toISOString(), paired: !!key },
        controller: new AbortController(),
        missedProbes: 0
      };
      entries.set(id, entry);
      for (const listener of listeners) listener({ id, ...entry.power });
      void poll(id, entry);
    }
  }

  sync();
  const timer = setInterval(sync, interval);
  return {
    get(id: string) {
      sync();
      return entries.get(id)?.power;
    },
    all() {
      sync();
      return [...entries].map(([id, entry]) => ({ id, ...entry.power }));
    },
    subscribe(listener: (event: Event) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    close() {
      stopped = true;
      clearInterval(timer);
      for (const entry of entries.values()) dispose(entry);
      entries.clear();
      listeners.clear();
    }
  };
}
