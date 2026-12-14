<script lang="ts">
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { clockText, music, type MediaItem } from '$lib/music.svelte';
  import { t } from '$lib/texts';
  import Art from './Art.svelte';
  import Icon from './Icon.svelte';

  const FILTER_FROM = 10;
  let filter = $state('');
  const folder = $derived(music.path.at(-1)?.id);
  const shown = $derived(
    music.items.filter((item) => (item.kind === 'folder' || item.playable) && `${item.title} ${item.artist ?? ''}`.toLowerCase().includes(filter.trim().toLowerCase()))
  );
  const songs = $derived(music.items.filter((item) => item.playable).length);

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
    const root = parts.slice(0, musicIndex + 1).join('/');
    try {
      const segments = parts.slice(musicIndex + 1).filter(Boolean).map(decodeId);
      return { root, server: segments[0] ?? null, folders: segments.slice(1) };
    } catch {
      return { root, server: '', folders: [] as string[] };
    }
  });
  const url = (server: string | null, folders: string[] = []) =>
    location.root + (server === null ? '' : '/' + [server, ...folders].map(encodeId).join('/'));
  const navigate = (server: string | null, folders: string[] = []) => goto(url(server, folders), { noScroll: true });

  $effect(() => {
    const { server, folders } = location;
    void music.browse(server, folders);
    return () => music.cancelBrowse();
  });

  const open = (item: MediaItem) => item.kind === 'folder'
    ? navigate(location.server, [...location.folders, item.id])
    : music.play(item);
</script>

<section>
  {#if music.server}
    <nav aria-label={t.servers}>
      <a href={url(null)}>{t.servers}</a>
      {#each music.path as step, index (index)}
        <a aria-current={index === music.path.length - 1 && !music.missing ? 'page' : undefined} href={url(location.server, location.folders.slice(0, index))}><bdi>{step.title}</bdi></a>
      {/each}
    </nav>
    {#if songs > 1 || music.items.length >= FILTER_FROM}
      <div class="actions">
        {#if music.items.length >= FILTER_FROM}
          <label class="field"><input type="search" bind:value={filter} placeholder={t.filter} aria-label={t.filter} /></label>
        {/if}
        {#if songs > 1}
          <button type="button" class="key primary" onclick={() => music.play()}><Icon name="play" size={20} />{t.playAll}</button>
        {/if}
      </div>
    {/if}
  {/if}

  {#if music.loading}
    <p role="status">{t.mediaLoading}</p>
  {:else if music.failed}
    <p role="alert">{t.mediaFailed}</p>
    <button type="button" class="key" onclick={() => music.browse(location.server, location.folders)}>{t.retry}</button>
  {:else if music.missing}
    <p role="alert">{music.missing === 'server' ? t.mediaServerMissing : t.mediaFolderMissing}</p>
    {#if music.missing === 'server'}<a href={url(null)}>{t.servers}</a>{/if}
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
    <p>{filter ? t.filterEmpty : t.mediaEmpty}</p>
  {:else}
    <ul>
      {#each shown as item (item.id)}
        <li>
          <button type="button" class="row" onclick={() => open(item)}>
            <Art url={item.art} icon={item.kind === 'folder' ? 'folder' : item.kind === 'video' ? 'screen' : 'music'} />
            <span class="text">
              <bdi>{item.title}</bdi>
              {#if item.artist}<small><bdi>{item.artist}</bdi></small>{/if}
            </span>
            {#if item.duration}<small>{clockText(item.duration)}</small>{/if}
          </button>
          {#if item.playable}
            <button type="button" class="add" aria-label="{t.addToQueue}: {item.title}" title={t.addToQueue} onclick={() => music.add(item)}><Icon name="plus" size={20} /></button>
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
    display: flex;
    flex-wrap: wrap;
    align-items: center;
  }

  nav a {
    display: inline-flex;
    align-items: center;
    text-decoration: none;
    min-block-size: 2.5rem;
    padding: 0 0.4rem;
    background: transparent;
    color: var(--accent);
  }

  nav a + a::before {
    content: '/';
    padding-inline-end: 0.8rem;
    color: var(--soft);
  }

  nav a[aria-current] {
    color: var(--ink);
    font-weight: 600;
  }

  .actions {
    display: flex;
    gap: 0.5rem;
  }

  .actions .field {
    flex: 1;
    min-inline-size: 0;
  }

  .actions .field input {
    min-block-size: 3.25rem;
    background: var(--surface);
  }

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
    border-radius: 0.8rem;
    background: transparent;
    color: var(--soft);
  }
</style>
