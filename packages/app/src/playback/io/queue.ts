import type { Player, PreparedMedia } from 'dlna.js';
import type { LibraryItem } from '../core/actions.ts';

type PreparedTrack = PreparedMedia & Pick<LibraryItem, 'server' | 'item'>;
export type Track = LibraryItem | PreparedTrack;

// The renderer chooses the actual media resource. Keep its library identity
// alongside it so two servers with the same title or object ID never match.
export function prepareTracks(player: Player, tracks: Track[]): Promise<PreparedTrack[]> {
  return Promise.all(tracks.map(async (track) => ({
    ...await player.device.prepare(track), server: track.server, item: track.item
  })));
}
type Entry = { key: number; track: Track };
type Undo = { token: string; until: number; run: () => Promise<boolean> };

/** A renderer may not exist yet. Keep original media until playback needs a device
 * to choose its format. Once playing, the DLNA player owns the only live queue. */
export class PlaybackQueue {
  #saved?: Entry[];
  #nextKey = -1;
  #undo?: Undo;

  constructor(private player: () => Player | undefined, private changed: () => void) {}

  get entries(): Entry[] {
    return this.#saved ?? this.player()?.state.entries ?? [];
  }

  get state() {
    const state = this.player()?.state;
    if (!this.#saved) return state;
    const current = this.#saved.find(({ key }) => key === state?.current)?.key ?? null;
    return { entries: this.#saved, phase: 'idle' as const, current, position: 0 };
  }

  #live() {
    const player = this.player();
    return !this.#saved && player && player.state.phase !== 'idle' ? player : undefined;
  }

  #save(entries: Entry[]) {
    this.#saved = entries;
    this.changed();
  }

  started() {
    this.#saved = undefined;
  }

  invalidate() {
    this.#undo = undefined;
  }

  #remember(run: Undo['run']) {
    const token = crypto.randomUUID();
    this.#undo = { token, until: Date.now() + 30_000, run };
    return token;
  }

  async undo(token: string) {
    const edit = this.#undo;
    if (!edit || edit.token !== token || edit.until < Date.now()) return false;
    this.invalidate();
    return edit.run();
  }

  async append(items: LibraryItem[]) {
    this.invalidate();
    const before = this.entries;
    const player = this.#live();
    if (player) await player.add(await prepareTracks(player, items));
    else this.#save([...before, ...items.map((track) => ({ key: this.#nextKey--, track }))]);
    const added = this.entries.slice(before.length);
    const token = this.#remember(async () => {
      const current = this.#live();
      if (current) {
        if (added.some((entry) => entry.key === current.state.current)) return false;
        for (const entry of added) await current.remove(entry.key);
      } else this.#save(before);
      return true;
    });
    return { token, position: before.length + 1 };
  }

  async remove(key: number) {
    const before = this.entries;
    const index = before.findIndex((entry) => entry.key === key);
    if (index < 0) return;
    this.invalidate();
    const player = this.#live();
    if (player) await player.remove(key);
    else this.#save(before.toSpliced(index, 1));
    return this.#remember(async () => {
      const current = this.#live();
      if (current) {
        await current.add([before[index]!.track]);
        await current.move(current.state.entries.at(-1)!.key, index);
      } else this.#save(before);
      return true;
    });
  }

  async move(key: number, to: number) {
    const entries = this.entries;
    const index = entries.findIndex((entry) => entry.key === key);
    if (index < 0) return false;
    this.invalidate();
    const player = this.#live();
    if (player) await player.move(key, to);
    else this.#save(entries.toSpliced(index, 1).toSpliced(Math.max(0, to), 0, entries[index]!));
    return true;
  }

  async clear() {
    this.invalidate();
    const player = this.#live();
    if (player) await player.clear();
    else this.#save([]);
  }
}
