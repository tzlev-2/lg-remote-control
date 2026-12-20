<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { replaceState } from '$app/navigation';
  import { page } from '$app/state';
  import { remote } from '$lib/remote.svelte';
  import { t } from '$lib/texts';
  import type { Tv } from '$lib/tv-list';
  import { closeChild, goToTv, homePath, openChild, openTvList, settingsPath, tvPath } from '$lib/ui-navigation';
  import type { RemoteActivity, TvTab } from 'app/contract';
  import { decodeTvId } from '$lib/ui-paths';
  import AppsView from './AppsView.svelte';
  import KeyboardSheet from './KeyboardSheet.svelte';
  import MediaBrowser from './MediaBrowser.svelte';
  import MessageSheet from './MessageSheet.svelte';
  import OnScreenBanner from './OnScreenBanner.svelte';
  import PageSheet from './PageSheet.svelte';
  import PowerOffSheet from './PowerOffSheet.svelte';
  import { music } from '$lib/music.svelte';
  import PlaybackSheet from './PlaybackSheet.svelte';
  import QueueView from './QueueView.svelte';
  import RemotePad from './RemotePad.svelte';
  import RemoteTools from './RemoteTools.svelte';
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
  const unavailable = $derived(!!selected && (
    (selected.dlnaOnly && (requestedTab === 'apps' || !!activity)) ||
    ((tab === 'music' || tab === 'queue') && !remote.music)
  ));

  const showBanner = $derived(connected && !unavailable && (tab === 'remote' || tab === 'apps') && remote.onScreen !== null);
  let bannerHeight = $state(0);
  let powerConnection = $state<number | null>(null);
  let powerTrigger: HTMLElement | null = null;
  function openPower(trigger?: HTMLElement) {
    if (connection === null) return;
    powerTrigger = trigger ?? null;
    powerConnection = connection;
  }
  async function closePower() {
    const trigger = powerTrigger;
    powerTrigger = null;
    powerConnection = null;
    await tick();
    if (trigger?.isConnected) trigger.focus();
  }
  $effect(() => {
    if (powerConnection !== null && powerConnection !== connection) closePower();
  });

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
    if (selected?.id === tv.id) return;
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

<main class:wide={tab === 'remote' && connected && showScreen} class:with-banner={showBanner} class:with-undo={remote.undo && (tab === 'music' || tab === 'queue')}
  style:--banner-height={`${bannerHeight}px`}>
  <header>
    <h1>{t.title}</h1>
    <TvPicker onback={showScreen && connected ? closeActivity : undefined} {target} {selected} {connection} showList={!tvId} onpick={choose}
      onsettings={() => void openChild(settingsPath())} ondisconnect={disconnect} onpower={openPower} />
  </header>

  {#if selected?.power?.state === 'screenOff'}<p role="status">{t.screenOffPlaying}</p>{/if}

  {#if showBanner}
    <OnScreenBanner bind:height={bannerHeight} />
  {/if}

  {#if tvId && !target && remote.listReady}
    <StatusCard message={t.tvNotFound} showList />
  {:else if tvId && !selected}
    <StatusCard message={remote.listFailed ? undefined : t.listLoading} />
  {:else if unavailable}
    <StatusCard message={t.viewUnavailable} showList />
  {:else if tab === 'music'}
    {#key selected?.id}<MediaBrowser />{/key}
  {:else if tab === 'queue'}
    <QueueView />
  {:else if tab === 'apps' && connected}
    {#key remote.selected?.ip}
      <AppsView />
    {/key}
  {:else if tab === 'remote' && connected}
    {#if showScreen}
      <div class="screen">
        {#key connection}<ScreenView />{/key}
        <div class="mobile-pad"><RemotePad onpower={openPower} compact /></div>
      </div>
    {/if}
    <div class="controls" class:screen-controls={showScreen}>
      {#key connection}<RemotePad onpower={openPower} />{/key}
      <RemoteTools {showScreen}
        onscreen={() => showScreen ? closeActivity() : openActivity('screen')}
        onkeyboard={() => openActivity('keyboard')}
        onmessage={() => openActivity('message')}
        onpage={() => openActivity('page')} />
    </div>
  {:else if tvId}
    <StatusCard />
  {/if}
</main>

{#if selected && (tab === 'music' || tab === 'queue') && music.prompt}
  <PlaybackSheet name={selected.name} />
{/if}

{#if connection !== null && powerConnection === connection}
  {#key connection}<PowerOffSheet name={selected?.name} onclose={closePower} />{/key}
{/if}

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
{/if}

<style>
  main {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    --shell-gap: 0.75rem;
    gap: var(--shell-gap);
    inline-size: min(100%, 27rem);
    min-block-size: 100dvh;
    margin-inline: auto;
    padding-block: calc(0.75rem + env(safe-area-inset-top)) calc(0.75rem + var(--footer-height));
    padding-inline: max(1rem, env(safe-area-inset-right), env(safe-area-inset-left));
  }

  main.with-undo { padding-block-end: calc(4.5rem + var(--footer-height)); }

  main.with-banner {
    --remote-banner-space: calc(var(--banner-height) + var(--shell-gap));
  }

  @media (max-height: 42rem) {
    main.with-banner { --shell-gap: 0.4rem; }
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

  main.wide { --shell-gap: .5rem; }
  main:has(> .controls):not(.wide) {
    align-content: stretch;
    grid-template-rows: auto;
    padding-block-end: max(calc(.75rem + var(--footer-height)), calc(8rem + env(safe-area-inset-bottom)));
  }
  main:has(> .controls):not(.wide) > :not(.controls) { align-self: start; }
  main:has(> .controls):not(.wide) > .controls {
    min-block-size: calc(100dvh - 12.25rem - var(--remote-banner-space, 0px) - env(safe-area-inset-top) - env(safe-area-inset-bottom));
    align-content: center;
  }
  @media (max-height: 42rem) {
    main { --shell-gap: .4rem; padding-block-start: calc(.4rem + env(safe-area-inset-top)); }
    main:has(> .controls):not(.wide) > .controls { min-block-size: auto; gap: .45rem; align-self: start; }
  }

  .screen {
    display: grid;
    gap: 0.5rem;
    align-self: start;
  }

  .controls {
    display: grid;
    align-content: start;
    gap: 0.75rem;
  }

  .screen-controls { display: none; }

  @media (min-width: 39rem) and (max-width: 59.99rem) and (orientation: landscape) {
    main.wide { inline-size: min(100%, 52rem); }
    .screen { grid-template-columns: minmax(0, 1fr) 19.5rem; align-items: center; }
  }

  @media (min-width: 60rem) {
    .screen-controls { display: grid; }
    .mobile-pad { display: none; }
    .screen { position: sticky; inset-block-start: 0.5rem; }

    main {
      padding-block-start: calc(1.5rem + env(safe-area-inset-top));
    }

    main.wide {
      grid-template-columns: minmax(0, 1fr) 25rem;
      inline-size: min(100%, 76rem);
      gap: 1.25rem;
    }

    main.wide header {
      grid-column: 1 / -1;
    }
  }
</style>
