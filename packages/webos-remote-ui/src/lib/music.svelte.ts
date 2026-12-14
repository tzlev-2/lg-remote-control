import { isRunning } from 'app/contract';
import { resolveProxyPath } from './env';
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

export interface PlayerView {
  stage: string;
  failure?: string;
  phase: 'idle' | 'starting' | 'playing' | 'paused';
  current: number | null;
  position: number;
  duration?: number;
  entries: { key: number; title?: string; artist?: string; art?: string; duration?: number }[];
}

const NOTHING: PlayerView = { stage: 'idle', phase: 'idle', current: null, position: 0, entries: [] };
const RETRY = 5000;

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
  failure = $derived(this.player.stage === 'failed' && !this.dismissed ? (t.failure[this.player.failure ?? ''] ?? t.commandFailed) : '');
  visible = $derived(this.running || !!this.failure || this.player.phase !== 'idle');

  #tv: string | null = null;
  #load = 0;

  /** עוקב אחרי מה שמתנגן במסך. מחזיר פונקציה שמפסיקה. */
  follow(tv: string | null) {
    this.#tv = tv;
    this.player = NOTHING;
    if (!tv) return;
    let source: EventSource;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const open = () => {
      source = new EventSource(resolveProxyPath(`/api/players/${encodeURIComponent(tv)}/events`));
      source.onmessage = (event) => {
        const view = JSON.parse(event.data) as PlayerView;
        if (view.stage !== 'failed') this.dismissed = false;
        this.player = view;
      };
      source.onerror = () => {
        if (source.readyState === EventSource.CLOSED) timer = setTimeout(open, RETRY);
      };
    };
    open();
    return () => {
      clearTimeout(timer);
      source.close();
    };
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

  /** מנגן את התיקייה, מהשיר שנבחר. */
  play(item?: MediaItem) {
    this.dismissed = false;
    return this.command('play', this.#target(item));
  }

  async add(item: MediaItem) {
    if (await this.command('add', this.#target(item))) remote.notify(t.added);
  }

  #target(item?: MediaItem) {
    return { server: this.server?.id, folder: this.path.at(-1)?.id, item: item?.id };
  }

  async command(action: string, extra: object = {}): Promise<boolean> {
    if (!this.#tv) return false;
    try {
      const response = await fetch(resolveProxyPath(`/api/players/${encodeURIComponent(this.#tv)}`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...extra })
      });
      if (!response.ok) throw new Error(String(response.status));
      return true;
    } catch {
      remote.notify(t.commandFailed);
      return false;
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
