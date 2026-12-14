<script lang="ts">
  import { untrack } from 'svelte';
  import { replaceState } from '$app/navigation';
  import { page } from '$app/state';
  import { music } from '$lib/music.svelte';
  import { remote } from '$lib/remote.svelte';
  import { t } from '$lib/texts';
  import type { Tv } from '$lib/tv-list';
  import { closeChild, goToTv, homePath, openChild, openTvList, settingsPath, tvPath } from '$lib/ui-navigation';
  import { tvTabs, type RemoteActivity, type TvTab } from 'app/contract';
  import { decodeTvId } from '$lib/ui-paths';
  import AppsView from './AppsView.svelte';
  import Icon from './Icon.svelte';
  import KeyboardSheet from './KeyboardSheet.svelte';
  import MediaBrowser from './MediaBrowser.svelte';
  import MessageSheet from './MessageSheet.svelte';
  import NowPlaying from './NowPlaying.svelte';
  import PageSheet from './PageSheet.svelte';
  import PowerOffSheet from './PowerOffSheet.svelte';
  import QueueView from './QueueView.svelte';
  import RemotePad from './RemotePad.svelte';
  import ScreenView from './ScreenView.svelte';
  import StatusCard from './StatusCard.svelte';
  import TvPicker from './TvPicker.svelte';

  let {
    tvId,
    requestedTab = 'remote',
    activity
  }: { tvId?: string; requestedTab?: TvTab; activity?: RemoteActivity } = $props();

  const id = $derived(decodeTvId(tvId));
  const target = $derived(id ? remote.findTv(id) : undefined);
  const selected = $derived(target && remote.selected?.id === target.id ? target : undefined);
  const connection = $derived(selected ? remote.connectionId : null);
  const connected = $derived(connection !== null);
  const dialog = $derived(activity && activity !== 'screen' ? activity : undefined);
  const screenPath = $derived(target ? tvPath(target.id, 'remote', 'screen') : undefined);
  const returnToScreen = $derived(!!dialog && screenPath !== undefined && page.state.returnTo === screenPath);
  const showScreen = $derived(activity === 'screen' || returnToScreen);
  const tab = $derived(selected?.dlnaOnly && requestedTab === 'remote' ? 'music' : requestedTab);
  const labels: Record<TvTab, string> = { remote: t.tabRemote, apps: t.tabApps, music: t.tabMusic, queue: t.tabQueue };
  const tabs = $derived(tvTabs.filter((id) => {
    if (id === 'remote') return !selected?.dlnaOnly;
    if (id === 'apps') return connected;
    return !!selected && remote.music;
  }));
  const unavailable = $derived(!!selected && (
    (selected.dlnaOnly && (requestedTab === 'apps' || !!activity)) ||
    ((tab === 'music' || tab === 'queue') && !remote.music)
  ));

  let powerOffConnection = $state<number | null>(null);
  const closePowerOff = () => (powerOffConnection = null);
  let openedPath: string | undefined;
  let openedConnection: number | null = null;

  $effect(() => {
    const path = dialog && page.url.pathname;
    if (path !== openedPath) {
      openedPath = path;
      openedConnection = null;
    }
    if (!path) return;
    // A connection-scoped form must close when its session is replaced.
    if (openedConnection !== null && openedConnection !== connection) untrack(closeActivity);
    openedConnection = connection;
  });

  function choose(tv: Tv) {
    const next = tv.dlnaOnly
      ? (tab === 'queue' ? 'queue' : 'music')
      : (tab === 'apps' || ((tab === 'music' || tab === 'queue') && remote.music) ? tab : 'remote');
    const path = tvPath(tv.id, next);
    if (page.url.pathname === path) {
      remote.select(tv);
      return;
    }
    if (page.url.pathname === homePath) replaceState('', { chooseTv: true });
    void goToTv(tv.id, next);
  }

  function goToTab(id: TvTab) {
    if (selected) void goToTv(selected.id, id);
  }

  function openActivity(id: RemoteActivity) {
    if (selected && connected) void openChild(tvPath(selected.id, 'remote', id));
  }

  function closeActivity() {
    if (returnToScreen && screenPath) closeChild(screenPath);
    else if (target) closeChild(tvPath(target.id, 'remote'));
  }

  function disconnect() {
    remote.disconnect();
    void openTvList(true);
  }
</script>

<main class:wide={tab === 'remote' && connected && showScreen} class:playing={music.visible}>
  <header>
    <h1>{t.title}</h1>
    <TvPicker selectedId={selected?.id} onpick={choose} onsettings={() => void openChild(settingsPath())} />
    {#if tabs.length > 1}
      <div class="tabs" role="group" aria-label={t.tabs}>
        {#each tabs as id (id)}
          <button type="button" aria-pressed={tab === id} onclick={() => goToTab(id)}>
            {labels[id]}{id === 'queue' && music.player.entries.length ? ` (${music.player.entries.length})` : ''}
          </button>
        {/each}
      </div>
    {/if}
    {#if connected && (tab === 'remote' || tab === 'apps')}
      <div class="bar">
        <span class="status">{t.status.connected}</span>
        <button type="button" class="leave" onclick={disconnect}>{t.disconnect}</button>
        <button type="button" class="off" onclick={() => (powerOffConnection = connection)}><Icon name="power" size={20} />{t.turnOff}</button>
      </div>
    {/if}
  </header>

  {#if tvId && !target && remote.listReady}
    <StatusCard message={t.tvNotFound} showList />
  {:else if tvId && !selected}
    <StatusCard message={remote.listFailed ? undefined : t.listLoading} />
  {:else if unavailable}
    <StatusCard message={t.viewUnavailable} showList />
  {:else if tab === 'music'}
    <MediaBrowser />
  {:else if tab === 'queue'}
    <QueueView />
  {:else if tab === 'apps' && connected}
    {#key remote.selected?.ip}
      <AppsView />
    {/key}
  {:else if tab === 'remote' && connected}
    {#if showScreen}
      <div class="screen"><ScreenView /></div>
    {/if}
    <div class="controls">
      <RemotePad />
      <div class="tools">
        <button type="button" class="key" aria-pressed={showScreen} onclick={() => showScreen ? closeActivity() : openActivity('screen')}>
          <Icon name="screen" />{t.screen}
        </button>
        <button type="button" class="key" onclick={() => openActivity('keyboard')}><Icon name="keyboard" />{t.keyboard}</button>
        <button type="button" class="key" onclick={() => openActivity('message')}><Icon name="message" />{t.message}</button>
        <button type="button" class="key" onclick={() => openActivity('page')}><Icon name="page" />{t.openPage}</button>
      </div>
    </div>
  {:else}
    <StatusCard />
  {/if}
</main>

{#if connected && dialog}
  {#key connection}
    {#if dialog === 'keyboard'}
      <KeyboardSheet onclose={closeActivity} />
    {:else if dialog === 'message'}
      <MessageSheet onclose={closeActivity} />
    {:else}
      <PageSheet onclose={closeActivity} />
    {/if}
  {/key}
{:else if connected && powerOffConnection === connection}
  <PowerOffSheet onclose={closePowerOff} />
{/if}

<style>
  main {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    gap: 0.75rem;
    inline-size: min(100%, 27rem);
    min-block-size: 100dvh;
    margin-inline: auto;
    padding: 0.75rem 1rem calc(0.75rem + env(safe-area-inset-bottom));
  }

  main.playing {
    padding-block-end: calc(9.5rem + env(safe-area-inset-bottom));
  }

  .tabs {
    display: flex;
    gap: 0.25rem;
    padding: 0.25rem;
    border-radius: 1rem;
    background: var(--surface);
  }

  .tabs button {
    flex: 1;
    min-inline-size: 0;
    min-block-size: 2.75rem;
    padding-inline: 0.25rem;
    overflow-wrap: anywhere;
    border-radius: 0.8rem;
    background: transparent;
  }

  .tabs button[aria-pressed='true'] {
    background: var(--key-down);
    font-weight: 600;
  }

  h1 {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    margin: 0;
    overflow: hidden;
    clip-path: inset(50%);
  }

  header {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    min-inline-size: 0;
    gap: 0.5rem;
  }

  .bar {
    display: flex;
    align-items: center;
  }

  .status {
    display: flex;
    margin-inline-end: auto;
    align-items: center;
    gap: 0.5rem;
    color: var(--soft);
  }

  .status::before {
    content: '';
    inline-size: 0.6rem;
    aspect-ratio: 1;
    border-radius: 50%;
    background: var(--accent);
  }

  .leave,
  .off {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    min-block-size: 2.75rem;
    padding: 0 0.9rem;
    border-radius: 0.9rem;
    background: transparent;
    font-weight: 600;
  }

  .leave {
    color: var(--ink);
  }

  .off {
    color: var(--danger);
  }

  .leave:active,
  .off:active {
    background: var(--key-down);
  }

  .wide {
    --dpad: 11.5rem;
  }

  .screen {
    position: sticky;
    inset-block-start: 0.5rem;
    z-index: 1;
    align-self: start;
  }

  .controls {
    display: grid;
    gap: 0.75rem;
  }

  .tools {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.5rem;
    inline-size: 100%;
    max-inline-size: 25rem;
    margin-inline: auto;
  }

  .tools .key {
    flex-direction: column;
    gap: 0.1rem;
    min-block-size: 3.75rem;
    padding-inline: 0.25rem;
    background: var(--surface);
    font-size: 0.85rem;
  }

  .tools .key[aria-pressed='true'] {
    background: var(--accent);
    color: var(--accent-ink);
  }

  @media (min-width: 60rem) {
    main {
      padding-block-start: 1.5rem;
    }

    main.wide {
      --dpad: 15.5rem;
      grid-template-columns: minmax(0, 1fr) 25rem;
      inline-size: min(100%, 76rem);
      gap: 1.25rem;
    }

    main.wide header {
      grid-column: 1 / -1;
    }
  }
</style>
