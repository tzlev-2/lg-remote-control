import { isRunning, type PlayerView } from 'app/contract';
import { resolveProxyPath } from './env';
import { readEventSnapshot, watchEventStream } from './event-source';
import { remote } from './remote.svelte';
import { t } from './texts';

export interface MediaItem {
  id: string;
  title: string;
  kind: 'folder' | 'audio' | 'video' | 'image' | 'other';
  artist?: string;
  art?: string;
  duration?: number;
  count?: number;
  playable: boolean;
}

type Selection = { server: string; folder: string; item?: string; items?: string[] };
type Prompt = { kind: 'play'; target: Selection; count: number } | { kind: 'jump'; key: number } | { kind: 'clear' };
type Receipt = { token?: string; position?: number };

const NOTHING: PlayerView = { stage: 'idle', phase: 'idle', current: null, position: 0, entries: [] };

type Folder = { id: string; title: string };

class MusicState {
  servers = $state<{ id: string; name: string }[]>([]);
  server = $state<{ id: string; name: string } | null>(null);
  path = $state<Folder[]>([]);
  items = $state.raw<MediaItem[]>([]);
  loading = $state(false);
  failed = $state(false);
  missing = $state<'server' | 'folder' | null>(null);
  player = $state.raw<PlayerView>(NOTHING);
  /** כישלון שכבר נסגר. */
  dismissed = $state(false);

  running = $derived(isRunning(this.player.stage));
  current = $derived(this.player.entries.find((entry) => entry.key === this.player.current));
  active = $derived(this.player.phase !== 'idle');
  currentItem = $derived(this.active && this.current?.server === this.server?.id ? this.current?.item : undefined);
  failure = $derived(this.player.stage === 'failed' && !this.dismissed ? (t.failure[this.player.failure ?? ''] ?? t.commandFailed) : '');
  visible = $derived(this.running || !!this.failure || this.player.phase !== 'idle');

  expanded = $state(false);
  prompt = $state.raw<Prompt | null>(null);
  offline = $derived(remote.phase === 'off' || remote.selected?.power?.state === 'off' || remote.selected?.power?.state === 'standby');
  added = $state.raw<Selection | null>(null);
  addedIds = $derived(new Set(this.added?.items));
  #tv: string | null = null;
  #load = 0;

  /** עוקב אחרי מה שמתנגן במסך. מחזיר פונקציה שמפסיקה. */
  follow(tv: string | null) {
    this.#tv = tv;
    this.expanded = false;
    this.prompt = null;
    this.added = null;
    this.dismissed = false;
    this.player = NOTHING;
    if (!tv) return;
    const url = resolveProxyPath(`/api/players/${encodeURIComponent(tv)}/events`);
    const receive = (message: string) => {
      if (tv !== this.#tv) return;
      const view = JSON.parse(message) as PlayerView;
      if (this.prompt && (view.entries.length !== this.player.entries.length ||
          view.entries.some((entry, i) => entry.key !== this.player.entries[i]?.key))) {
        this.prompt = null;
        remote.notify(t.queueChanged);
      }
      if (view.stage !== 'failed') this.dismissed = false;
      if (view.phase === 'idle') this.expanded = false;
      this.player = view;
    };
    return watchEventStream(url, 'message', receive, async (signal) => {
      const message = await readEventSnapshot(url, signal);
      if (message !== undefined && !signal.aborted) receive(message);
    });
  }

  /** Resolve each opaque folder against its parent to recover breadcrumb titles. */
  async browse(serverId: string | null, folders: string[]) {
    const load = ++this.#load;
    this.loading = true;
    this.failed = false;
    this.missing = null;
    this.server = null;
    this.path = [];
    this.items = [];
    try {
      const get = async <T>(url: string): Promise<T> => {
        const response = await fetch(resolveProxyPath(url), { cache: 'no-store' });
        if (!response.ok) throw new Error(String(response.status));
        return response.json() as Promise<T>;
      };
      const servers = await get<{ id: string; name: string }[]>('/api/media');
      if (load !== this.#load) return;
      this.servers = servers;
      if (serverId === null) return;
      const server = servers.find((item) => item.id.replace(/^uuid:/, '') === serverId);
      if (!server) {
        this.missing = 'server';
        return;
      }
      this.server = server;
      const path: Folder[] = [{ id: '0', title: server.name }];
      this.path = [...path];
      for (let index = 0; index <= folders.length; index++) {
        const folder = path[path.length - 1].id;
        const items = await get<MediaItem[]>(`/api/media/${encodeURIComponent(server.id)}/items?folder=${encodeURIComponent(folder)}`);
        if (load !== this.#load) return;
        if (index === folders.length) {
          this.items = items;
          return;
        }
        const next = items.find((item) => item.kind === 'folder' && item.id === folders[index]);
        if (!next) {
          this.missing = 'folder';
          return;
        }
        path.push({ id: next.id, title: next.title });
        this.path = [...path];
      }
    } catch {
      if (load === this.#load) this.failed = true;
    } finally {
      if (load === this.#load) this.loading = false;
    }
  }

  cancelBrowse() {
    ++this.#load;
    this.loading = false;
  }

  select(items: MediaItem[], single = false): Selection {
    const location = { server: this.server!.id, folder: this.path.at(-1)!.id };
    return single ? { ...location, item: items[0]!.id, items: [items[0]!.id] } : { ...location, items: items.map((item) => item.id) };
  }

  play(items: MediaItem[], single = false) {
    if (!items.length || this.running) return;
    const target = this.select(items, single);
    if (this.player.entries.length || this.offline) this.prompt = { kind: 'play', target, count: items.length };
    else void this.command('play', target);
  }

  entry(id: string) {
    const matches = (entry: PlayerView['entries'][number]) => entry.server === this.server?.id && entry.item === id;
    return this.current && matches(this.current) ? this.current : this.player.entries.find(matches);
  }

  open(item: MediaItem) {
    const queued = this.entry(item.id);
    if (!queued) this.play([item], true);
    else if (!this.active || this.offline || queued.key !== this.player.current) this.jump(queued.key);
    else if (this.player.phase === 'paused') void this.command('resume');
    else this.expanded = true;
  }

  jump(key: number) {
    if (this.offline) this.prompt = { kind: 'jump', key };
    else void this.command('jump', { key });
  }

  confirm() {
    const action = this.prompt;
    this.prompt = null;
    if (!action) return;
    if (action.kind === 'play') void this.command('play', action.target);
    else if (action.kind === 'jump') void this.command('jump', { key: action.key });
    else void this.command('clear');
  }

  async enqueue(target: Selection) {
    this.prompt = null;
    const receipt = await this.command('enqueue', target);
    if (!receipt?.token) return;
    this.added = target;
    const count = target.items?.length ?? 1;
    const message = count === 1 ? [t.added, t.addedAt(receipt.position!)].join(' ') : t.addedMany(count);
    this.#offerUndo(message, receipt.token);
  }

  async remove(key: number, title?: string) {
    const receipt = await this.command('remove', { key });
    if (receipt?.token) this.#offerUndo(t.removed(title ?? t.tabMusic), receipt.token);
  }

  #offerUndo(message: string, token: string) {
    const tv = this.#tv;
    remote.notify(message, () => {
      if (this.#tv === tv) void this.command('undo', { token });
    });
  }

  async command(action: string, extra: object = {}): Promise<Receipt | undefined> {
    const tv = this.#tv;
    if (!tv) return;
    this.added = null;
    if (remote.undo) remote.clearNotice();
    if (action === 'play' || action === 'jump') this.dismissed = false;
    if (action === 'play' || action === 'clear') {
      extra = { ...extra, expectedKeys: this.player.entries.map(({ key }) => key) };
    }
    try {
      const response = await fetch(resolveProxyPath(`/api/players/${encodeURIComponent(tv)}`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...extra })
      });
      const reply = await response.json();
      if (this.#tv !== tv) return;
      if (response.status === 409) {
        remote.notify(t.queueChanged);
        return;
      }
      if (!response.ok || !reply.ok) throw new Error(String(response.status));
      if (action === 'stop') remote.notify(t.stopSaved);
      return reply;
    } catch {
      if (this.#tv === tv) remote.notify(t.commandFailed);
    }
  }
}

export const music = new MusicState();

export const imageUrl = (url: string) => `${resolveProxyPath('/proxy')}?url=${encodeURIComponent(url)}`;

export function clockText(seconds: number | undefined): string {
  if (seconds === undefined) return '';
  const total = Math.max(0, Math.floor(seconds));
  const pad = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  return hours ? `${hours}:${pad(minutes)}:${pad(total % 60)}` : `${minutes}:${pad(total % 60)}`;
}
