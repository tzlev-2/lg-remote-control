<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { navigating, page } from '$app/state';
  import '../app.css';
  import '$lib/install.svelte';
  import { music } from '$lib/music.svelte';
  import { remote } from '$lib/remote.svelte';
  import { goToTv, updateTvId } from '$lib/ui-navigation';
  import { decodeTvId } from '$lib/ui-paths';
  import { loadLastTv } from '$lib/tv-list';
  import NowPlaying from './NowPlaying.svelte';

  let { children } = $props();

  const tvId = $derived(page.route.id?.startsWith('/tv/') ? decodeTvId(page.params.tv) : undefined);
  const target = $derived(tvId ? remote.findTv(tvId) : undefined);
  const musicTv = $derived(remote.music && remote.selected ? remote.selected.id : null);
  const settings = $derived(page.route.id?.startsWith('/settings'));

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
    void remote.loadList();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void remote.refreshList().catch(() => {});
    }, 15_000);
    return () => {
      clearInterval(timer);
      remote.stop();
    };
  });

  function onvisibilitychange() {
    if (document.visibilityState === 'visible') remote.resume();
  }
</script>

<svelte:document {onvisibilitychange} />

{@render children()}

{#if musicTv && !settings}<NowPlaying />{/if}

<div class="notice" class:raised={music.visible && !settings} role="status">
  {#if remote.notice}<p>{remote.notice}</p>{/if}
</div>

<style>
  .notice {
    position: fixed;
    inset-block-end: calc(1rem + env(safe-area-inset-bottom));
    inset-inline: 1rem;
    display: grid;
    justify-items: center;
    pointer-events: none;
  }

  .notice.raised {
    inset-block-end: calc(9rem + env(safe-area-inset-bottom));
  }

  .notice p {
    margin: 0;
    padding: 0.75rem 1.1rem;
    border-radius: 0.9rem;
    background: var(--ink);
    color: var(--bg);
  }
</style>
