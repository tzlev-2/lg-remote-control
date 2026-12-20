<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { navigating, page } from '$app/state';
  import '../app.css';
  import '$lib/install.svelte';
  import { t } from '$lib/texts';
  import { music } from '$lib/music.svelte';
  import { remote } from '$lib/remote.svelte';
  import { goToTv, updateTvId } from '$lib/ui-navigation';
  import { tvTabs, type TvTab } from 'app/contract';
  import { decodeTvId } from '$lib/ui-paths';
  import { loadLastTv } from '$lib/tv-list';
  import BottomNav from './BottomNav.svelte';
  import NowPlaying from './NowPlaying.svelte';

  let { children } = $props();

  const tvId = $derived(page.route.id?.startsWith('/tv/') ? decodeTvId(page.params.tv) : undefined);
  const target = $derived(tvId ? remote.findTv(tvId) : undefined);
  const musicTv = $derived(remote.music && remote.selected ? remote.selected.id : null);
  const settings = $derived(page.route.id?.startsWith('/settings'));
  const selected = $derived(target && remote.selected?.id === target.id ? target : undefined);
  const requestedTab = $derived(tvTabs.find((item) => item === page.params.tab) ?? (page.params.server !== undefined ? 'music' : 'remote'));
  const tab = $derived(selected?.dlnaOnly && requestedTab === 'remote' ? 'music' : requestedTab);
  const tabs = $derived(!selected ? [] : tvTabs.filter((item) => {
    if (item === 'remote') return !selected.dlnaOnly;
    if (item === 'apps') return remote.connectionId !== null;
    return remote.music;
  }));
  const showPlayer = $derived(!!selected && !!musicTv && music.visible);
  let footerHeight = $state(0);

  function navigate(tab: TvTab) {
    if (selected) void goToTv(selected.id, tab);
  }

  $effect(() => {
    const route = page.route.id;
    if (!remote.listReady || navigating.to) return;
    if (route === '/') {
      const last = loadLastTv();
      const tv = !page.state.chooseTv && typeof last?.id === 'string' && remote.tvs.find((item) => item.id === last.id);
      if (tv) {
        void goToTv(tv.id, tv.dlnaOnly ? 'music' : 'remote', true);
        return;
      }
    } else if (settings) {
      return;
    }

    const tv = target;
    // The URL and the list drive selection. Connection changes cannot restart this effect.
    untrack(() => {
      if (tv) {
        if (remote.selected?.id !== tv.id) remote.select(tv);
        if (tv.id !== tvId) void updateTvId(tv.id);
      } else if (remote.selected) {
        remote.deselect();
      }
    });
  });

  $effect(() => music.follow(musicTv));

  // המסך נדלק בשביל שיר, ולכן גם השלט יכול להתחבר.
  let lastStage = '';
  $effect(() => {
    const { stage } = music.player;
    if (stage === 'done' && lastStage === 'starting' && (remote.phase === 'off' || remote.phase === 'error')) void remote.start();
    lastStage = stage;
  });

  onMount(() => {
    try { remote.setTheme(localStorage.getItem('webos-remote-ui:theme') ?? 'auto'); } catch { /* Follow the device. */ }
    void remote.loadList();
    const stopPower = remote.watchPower();
    return () => {
      stopPower();
      remote.stop();
    };
  });

  function onvisibilitychange() {
    if (document.visibilityState === 'visible') remote.resume();
  }
</script>

<svelte:document {onvisibilitychange} />

<div style:--footer-height={tabs.length || showPlayer ? `${footerHeight}px` : 'env(safe-area-inset-bottom)'}>
  {@render children()}

  <div class="dock" class:docked={tabs.length || showPlayer} class:split={tabs.length && showPlayer}>
    <div class="notice" role="status">
      {#if remote.notice}
        <p><span>{remote.notice}</span>
          {#if remote.undo}
            <button type="button" onclick={() => { const undo = remote.undo; remote.clearNotice(); undo?.(); }}>{t.undo}</button>
          {/if}
        </p>
      {/if}
    </div>

    {#if tabs.length || showPlayer}
      <div class="footer" bind:offsetHeight={footerHeight}>
        {#if showPlayer}
          {#key musicTv}<NowPlaying />{/key}
        {/if}
        {#if tabs.length}
          <BottomNav {tabs} current={tab} queueCount={music.player.entries.length} onnavigate={navigate} />
        {/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .dock {
    position: fixed;
    inset-block-end: 0;
    inset-inline: max(env(safe-area-inset-right), env(safe-area-inset-left));
    z-index: 2;
    inline-size: min(100% - 2 * max(env(safe-area-inset-right), env(safe-area-inset-left)), 27rem);
    margin-inline: auto;
    pointer-events: none;
  }

  .footer {
    overflow: hidden;
    padding-block-end: env(safe-area-inset-bottom);
    border-radius: 1rem 1rem 0 0;
    background: var(--surface);
    box-shadow: 0 -0.15rem 0.85rem rgb(5 20 22 / 0.15);
    pointer-events: auto;
  }

  @media (min-width: 39rem) and (max-width: 59.99rem) and (orientation: landscape) {
    .dock.split { inline-size: min(100% - 2 * max(env(safe-area-inset-right), env(safe-area-inset-left)), 49rem); }
    .split .footer {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      align-items: center;
    }
  }

  .notice {
    position: absolute;
    inset-block-end: calc(0.75rem + env(safe-area-inset-bottom));
    inset-inline: 0.75rem;
    display: grid;
    justify-items: center;
  }

  .docked .notice {
    inset-block-end: calc(100% + 0.5rem);
  }

  .notice p {
    margin: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    min-block-size: 3rem;
    max-inline-size: 100%;
    padding: 0.3rem 1rem;
    border-radius: 0.95rem;
    background: var(--ink);
    color: var(--bg);
    box-shadow: 0 5px 20px #06141f26;
  }
  .notice p span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .notice p:has(button) { inline-size: 100%; }
  .notice button {
    pointer-events: auto;
    min-block-size: 44px;
    background: transparent;
    font-weight: 700;
    color: light-dark(#8ce4df, #00656c);
  }
</style>
