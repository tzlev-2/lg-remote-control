<script lang="ts">
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { encodeTvId } from '$lib/ui-paths';
  import { clockText, music, type MediaItem } from '$lib/music.svelte';
  import { t } from '$lib/texts';
  import Art from './Art.svelte';
  import Icon from './Icon.svelte';

  import { remote } from '$lib/remote.svelte';
  let filter = $state('');
  const folder = $derived(music.path.at(-1)?.id);
  const shown = $derived(
    music.items.filter((item) => (item.kind === 'folder' || item.playable) && `${item.title} ${item.artist ?? ''}`.toLowerCase().includes(filter.trim().toLowerCase()))
  );
  const songs = $derived(shown.filter((item) => item.playable));

  // חיפוש שייך לתיקייה אחת.
  $effect(() => {
    void folder;
    filter = '';
  });

  // URL parsers collapse dot-only segments, even when percent-encoded.
  // Escape them and the escape prefix before encoding each opaque ID.
  const encodeId = (id: string) => encodeURIComponent(id === '.' || id === '..' || id.startsWith('~') ? `~${id}` : id);
  const decodeId = (id: string) => {
    const decoded = decodeURIComponent(id);
    return decoded === '~.' || decoded === '~..' || decoded.startsWith('~~') ? decoded.slice(1) : decoded;
  };

  // Split before decoding: encoded slashes are part of an opaque folder ID.
  const location = $derived.by(() => {
    const parts = page.url.pathname.split('/');
    const musicIndex = parts.indexOf('music', 3);
    const tv = encodeTvId(page.params.tv!);
    try {
      const segments = parts.slice(musicIndex + 1).filter(Boolean).map(decodeId);
      return { tv, server: segments[0] ?? null, folders: segments.slice(1) };
    } catch {
      return { tv, server: '', folders: [] as string[] };
    }
  });
  const destination = (server: string, folders: string[] = []) => ({
    tv: location.tv, server: encodeId(server), folders: folders.map(encodeId).join('/')
  });
  const navigate = (server: string, folders: string[] = []) =>
    goto(resolve('/tv/[tv]/music/[server]/[...folders]', destination(server, folders)), { noScroll: true });

  $effect(() => {
    const { server, folders } = location;
    void music.browse(server, folders);
    return () => music.cancelBrowse();
  });

  const open = (item: MediaItem) => item.kind === 'folder'
    ? navigate(location.server!, [...location.folders, item.id])
    : music.open(item);
</script>

<section>
  {#if music.server}
    <h2><bdi>{music.path.at(-1)?.title}</bdi></h2>
    <nav aria-label={t.servers}>
      <a href={resolve('/tv/[tv]/[tab=tvTab]', { tv: location.tv, tab: 'music' })}>{t.servers}</a>
      {#each music.path.slice(0, music.missing ? undefined : -1) as step, index (index)}
        <a href={resolve('/tv/[tv]/music/[server]/[...folders]', destination(location.server!, location.folders.slice(0, index)))}><bdi>{step.title}</bdi></a>
      {/each}
    </nav>
    {#if music.items.length > 1}
      <div class="field search">
        <Icon name="search" size={20} />
        <input type="search" bind:value={filter} placeholder={t.filter} aria-label={t.filter} />
        {#if filter && shown.length}<button type="button" aria-label={t.filterClear} onclick={() => (filter = '')}><Icon name="close" size={18}/></button>{/if}
      </div>
      {#if songs.length}
        <div class="actions">
          <button type="button" class="key primary" disabled={music.running} onclick={() => music.play(songs)}>
            <Icon name="play" size={18} />{filter.trim() ? t.playCount(songs.length) : t.playAll + ' (' + songs.length + ')'}
          </button>
          <button type="button" class="key append" disabled={music.running} onclick={() => music.enqueue(music.select(songs))}>
            <Icon name="plus" size={18} />{filter.trim() ? t.enqueueResults : t.enqueueAll}
          </button>
        </div>
      {/if}
    {/if}
  {/if}

  {#if music.loading}
    <p role="status">{t.mediaLoading}</p>
  {:else if music.failed}
    <p role="alert">{t.mediaFailed}</p>
    <button type="button" class="key" onclick={() => music.browse(location.server, location.folders)}>{t.retry}</button>
  {:else if music.missing}
    <p role="alert">{music.missing === 'server' ? t.mediaServerMissing : t.mediaFolderMissing}</p>
    {#if music.missing === 'server'}<a href={resolve('/tv/[tv]/[tab=tvTab]', { tv: location.tv, tab: 'music' })}>{t.servers}</a>{/if}
    <button type="button" class="key" onclick={() => music.browse(location.server, location.folders)}>{t.retry}</button>
  {:else if !music.server}
    <ul>
      {#each music.servers as server (server.id)}
        <li><button type="button" class="row" onclick={() => navigate(server.id.replace(/^uuid:/, ''))}><Art icon="folder" /><span class="text"><bdi>{server.name}</bdi></span></button></li>
      {:else}
        <li class="empty"><p>{t.noServers}</p><button type="button" class="key" onclick={() => music.browse(null, [])}>{t.retry}</button></li>
      {/each}
    </ul>
  {:else if !shown.length}
    <p role="status">{filter ? t.filterEmpty : t.mediaEmpty}</p>
    {#if filter}<button type="button" class="key" onclick={() => (filter = '')}>{t.filterClear}</button>{/if}
  {:else}
    <ul>
      {#each shown as item (item.id)}
        {@const current = item.playable && music.currentItem === item.id}
        <li class:current>
          <button type="button" class="row" aria-current={current ? "true" : undefined} disabled={item.playable && music.running} onclick={() => open(item)}>
            <Art url={item.art} icon={item.kind === 'folder' ? 'folder' : item.kind === 'video' ? 'screen' : 'music'} />
            <span class="text">
              <bdi>{item.title}</bdi>
              {#if current || item.artist || item.duration}
                <small>
                  {#if current}{music.player.phase === 'paused' ? t.paused : t.playing}
                  {:else if item.artist}<bdi>{item.artist}</bdi>{/if}
                  {#if item.duration}{current || item.artist ? ' · ' : ''}<bdi dir="ltr">{clockText(item.duration)}</bdi>{/if}
                </small>
              {/if}
            </span>
            {#if item.playable}<Icon name={current && music.player.phase === 'playing' ? 'sound' : 'play'} size={16} />{/if}
          </button>
          {#if item.playable}
            {@const added = !!remote.undo && music.added?.server === music.server.id && music.added.folder === folder && music.addedIds.has(item.id)}
            <button type="button" class="add" class:added disabled={music.running} aria-label="{t.addToQueue}: {item.title}" title={t.addToQueue} onclick={() => music.enqueue(music.select([item], true))}><Icon name={added ? 'check' : 'plus'} size={20} /></button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  section {
    display: grid;
    gap: 0.75rem;
    min-inline-size: 0;
  }

  nav {
    margin-block-start: -.65rem;
    font-size: .9rem;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
  }

  nav a {
    display: inline-flex;
    align-items: center;
    text-decoration: none;
    min-block-size: 2.25rem;
    overflow-wrap: anywhere;
    padding: 0 0.4rem;
    background: transparent;
    color: var(--accent);
  }

  nav a + a::before {
    content: '/';
    padding-inline-end: 0.8rem;
    color: var(--soft);
  }

  h2 { margin: 0; overflow-wrap: anywhere; }
  .actions, .search { display: flex; align-items: center; gap: .45rem; }
  .actions { justify-content: space-between; }
  .actions button { font-size: .9rem; padding-inline: .5rem; min-block-size: 2.8rem; gap: .3rem; }
  .append { background: transparent; color: var(--accent); font-weight: 650; }
  .search { padding-inline: .85rem .3rem; border-radius: 1rem; background: var(--surface); color: var(--soft); }
  .search input { flex: 1; background: transparent; min-inline-size: 0; border: 0; min-block-size: 3rem; color: var(--ink); }
  .search input::-webkit-search-cancel-button { display: none; }
  .search button { display: grid; place-items: center; background: transparent; inline-size: 2.75rem; block-size: 2.75rem; }
  .text > bdi { font-weight: 650; }
  li.current { background: color-mix(in srgb, var(--key-down) 55%, var(--surface)); }
  li.current small { color: var(--accent); }

  p {
    margin: 1.5rem 0;
    color: var(--soft);
    text-align: center;
  }

  ul {
    margin: 0;
    padding: 0;
    border-radius: 1.25rem;
    background: var(--surface);
    list-style: none;
    overflow: hidden;
  }

  li {
    display: flex;
    align-items: center;
    content-visibility: auto;
    contain-intrinsic-block-size: auto 4.25rem;
  }

  li + li {
    border-block-start: 1px solid var(--line);
  }

  .empty {
    display: grid;
    padding: 0 1rem 1rem;
  }

  .row {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-inline-size: 0;
    min-block-size: 4.25rem;
    padding: 0.5rem 0.75rem;
    background: transparent;
    text-align: start;
  }

  .row:active,
  .add:active {
    background: var(--key-down);
  }

  .row:focus-visible,
  .add:focus-visible {
    outline-offset: -3px;
  }

  .text {
    flex: 1;
    display: grid;
    min-inline-size: 0;
    overflow-wrap: anywhere;
    line-height: 1.3;
  }

  small {
    color: var(--soft);
    font-variant-numeric: tabular-nums;
  }

  .add {
    display: grid;
    place-items: center;
    inline-size: 3rem;
    block-size: 3rem;
    margin-inline-end: 0.35rem;
    border-radius: 50%;
    background: var(--key);
    color: var(--accent);
  }
  .added {
    background: var(--key-down);
  }
</style>
