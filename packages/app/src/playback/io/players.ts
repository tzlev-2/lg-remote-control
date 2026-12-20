import { setTimeout } from 'node:timers/promises';
import { DlnaError, isPlayable, type Device, type MediaItem, type Player, type Watcher } from 'dlna.js';
import { waitAwake } from 'wake-on-lan';
import type { Power } from '../../power/index.ts';
import type { Tv } from '../../tvs/index.ts';
import { initialPlay, type PlayState } from '../core/play-on-tv.ts';
import { playerView } from '../core/view.ts';
import type { LibraryItem } from '../core/actions.ts';
import { PlaybackQueue, prepareTracks, type Track } from './queue.ts';
import { playOnTv } from './play-on-tv.ts';

type FindDevice = (id: string) => Device | undefined;

const WAKE_TIMEOUT = 60_000;
const FIND_TIMEOUT = 45_000;

/** מסך אחד: מה מתנגן בו ומה קורה בדרך לשם. */
class Session {
  play: PlayState = initialPlay;
  player?: Player;
  readonly queue = new PlaybackQueue(() => this.player, () => this.#changed());
  #pending: Promise<void> = Promise.resolve();

  /** Keep a multi-step edit and its undo receipt together across clients. */
  edit<T>(task: () => Promise<T>): Promise<T> {
    const result = this.#pending.then(task);
    this.#pending = result.then(() => {}, () => {});
    return result;
  }
  error?: string;
  #stop?: AbortController;
  #listeners = new Set<() => void>();

  constructor(readonly tv: Tv, private watcher: Watcher, private power: Power | null, private findDevice: FindDevice) {}

  view() {
    return playerView(this.play, this.error, this.queue.state);
  }

  subscribe(listener: () => void) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #changed() {
    for (const listener of this.#listeners) listener();
  }

  renderer(): Device | undefined {
    if (this.tv.udn) return this.findDevice(this.tv.udn);
    return [...this.watcher.devices.values()].find((device) => device.isRenderer && device.address === this.tv.ip);
  }

  cancel() {
    this.#stop?.abort();
  }

  /** מנגן, ומדליק את המסך קודם אם צריך. */
  async start(items: Track[], first: number): Promise<PlayState> {
    this.cancel();
    this.queue.invalidate();
    const stop = (this.#stop = new AbortController());
    this.error = undefined;
    const { tv, power } = this;
    const mac = tv['mac-address'];
    let device: Device | undefined;
    return playOnTv(
      {
        canWake: !!power && !!mac,
        run: async (effect, signal) => {
          switch (effect) {
            case 'check':
              return !power || !mac || waitAwake(tv.ip, 2000, { signal, isAwake: (ip) => power.isAwake(ip) });
            case 'wake':
              await power!.wake(mac!, tv.wol_broadcast);
              return waitAwake(tv.ip, WAKE_TIMEOUT, { signal, isAwake: (ip) => power!.isAwake(ip) });
            case 'find':
              return !!(device = await this.#find(signal));
            case 'play':
              try {
                const player = this.#playerFor(device!);
                const prepared = await prepareTracks(player, items);
                if (signal.aborted) return false;
                await player.play(prepared, first);
                // בוטל בזמן שהניגון התחיל.
                if (signal.aborted) await player.stop();
                return true;
              } catch (error) {
                this.error = error instanceof Error ? error.message : String(error);
                return false;
              }
          }
        }
      },
      stop.signal,
      (state) => {
        if (this.#stop !== stop) return;
        this.play = state;
        this.#changed();
      }
    );
  }

  /** מסך שנדלק עכשיו מופיע ברשימה לפני שהוא מוכן, ולכן בודקים שהוא עונה. */
  async #find(signal: AbortSignal): Promise<Device | undefined> {
    const end = Date.now() + FIND_TIMEOUT;
    for (let round = 0; !signal.aborted; round++) {
      const device = this.renderer();
      if (device && (await device.status({ signal }).then(() => true, () => false))) return device;
      if (Date.now() >= end) return undefined;
      if (round % 5 === 0) void this.watcher.search().catch(() => {});
      await setTimeout(1000);
    }
  }

  #playerFor(device: Device): Player {
    if (this.player?.device === device) return this.player;
    this.player?.close();
    this.player = device.queue();
    this.player.subscribe((state, error) => {
      if (state.phase !== 'idle') this.queue.started();
      this.error = error ? (error instanceof Error ? error.message : String(error)) : undefined;
      this.#changed();
    });
    return this.player;
  }
}

export function createPlayers(findTv: (id: string) => Tv | undefined, watcher: Watcher, power: Power | null, findDevice: FindDevice) {
  const sessions = new Map<string, Session>();

  async function listPlayable(serverId: string, folder: string): Promise<LibraryItem[]> {
    const server = findDevice(serverId);
    if (!server?.isServer) throw new DlnaError('שרת המדיה לא זמין כרגע.');
    const items: MediaItem[] = [];
    for await (const item of server.browse(folder)) items.push(item);
    return items.filter(isPlayable).map((track) => ({ ...track, server: server.id, item: track.id }));
  }

  function session(id: string): Session | undefined {
    const tv = findTv(id);
    const old = sessions.get(id);
    if (!tv) return old;
    if (old && old.tv.ip === tv.ip && old.tv.udn === tv.udn) return old;
    old?.cancel();
    old?.player?.close();
    const created = new Session(tv, watcher, power, findDevice);
    sessions.set(id, created);
    return created;
  }

  return { session, listPlayable };
}

export type Players = ReturnType<typeof createPlayers>;
