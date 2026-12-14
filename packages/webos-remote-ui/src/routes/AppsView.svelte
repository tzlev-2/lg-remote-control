<script lang="ts">
  import { onMount } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { BROWSER_APP_ID, remote, type TvApp } from '$lib/remote.svelte';
  import { t } from '$lib/texts';
  import OnScreenBanner from './OnScreenBanner.svelte';

  const FOREGROUND_INTERVAL = 1500;
  const brokenIcons = new SvelteSet<string>();
  let apps = $state<TvApp[] | null>(null);
  let failed = $state(false);
  let foreground = $state<string | null>(null);
  let mounted = false;
  let foregroundVersion = 0;

  async function closeBrowser() {
    const closed = await remote.closePage();
    if (closed && mounted) {
      // Ignore a foreground reply sampled before the browser closed.
      foregroundVersion++;
      foreground = null;
    }
  }

  async function load() {
    failed = false;
    try {
      const list = await remote.apps();
      if (mounted) apps = list;
    } catch {
      if (mounted) failed = true;
    }
  }

  onMount(() => {
    mounted = true;
    let timer: ReturnType<typeof setTimeout>;

    async function refreshForeground() {
      if (document.visibilityState === 'visible') {
        const version = foregroundVersion;
        const id = await remote.foregroundAppId().catch(() => null);
        if (!mounted) return;
        if (version === foregroundVersion) foreground = id;
      }
      timer = setTimeout(refreshForeground, FOREGROUND_INTERVAL);
    }

    void load();
    void refreshForeground();
    return () => {
      mounted = false;
      clearTimeout(timer);
    };
  });
</script>

{#if foreground === BROWSER_APP_ID && !remote.onScreen}
  <OnScreenBanner browserInForeground onclose={closeBrowser} />
{/if}

{#if failed}
  <div class="feedback">
    <p class="error" role="alert">{t.appsFailed}</p>
    <button class="key" type="button" onclick={load}>{t.retry}</button>
  </div>
{:else if !apps}
  <p class="feedback" role="status">{t.appsLoading}</p>
{:else if apps.length === 0}
  <p class="feedback" role="status">{t.appsEmpty}</p>
{:else}
  <ul class="apps" aria-label={t.tabApps}>
    {#each apps as app (app.id)}
      <li>
        <button type="button" aria-current={foreground === app.id ? 'true' : undefined} onclick={() => remote.launch(app.id)}>
          {#if app.icon && !brokenIcons.has(app.id)}
            <img class="icon" src={app.icon} alt="" loading="lazy" onerror={() => brokenIcons.add(app.id)} />
          {:else}
            <span class="icon fallback" aria-hidden="true">{Array.from(app.title)[0]}</span>
          {/if}
          <span class="title" dir="auto">{app.title}</span>
          {#if foreground === app.id}<span class="foreground" aria-hidden="true">{t.appForeground}</span>{/if}
        </button>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .apps {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 6.25rem), 1fr));
    gap: 0.5rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    min-inline-size: 0;
  }

  li button {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.35rem;
    inline-size: 100%;
    block-size: 100%;
    padding: 0.65rem 0.4rem;
    border: 2px solid transparent;
    border-radius: 0.9rem;
    background: var(--surface);
  }

  li button[aria-current='true'] {
    border-color: var(--accent);
  }

  li button:active {
    background: var(--key-down);
  }

  .icon {
    inline-size: 3rem;
    aspect-ratio: 1;
    border-radius: 0.65rem;
    object-fit: contain;
  }

  .fallback {
    display: grid;
    place-items: center;
    background: var(--key-down);
    font-size: 1.4rem;
    font-weight: 600;
  }

  .title {
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    font-size: 0.9rem;
    line-height: 1.25;
  }

  .foreground {
    color: var(--accent);
    font-size: 0.75rem;
    font-weight: 600;
  }

  .feedback {
    display: grid;
    justify-items: center;
    gap: 0.5rem;
    margin: 0;
    padding: 1rem;
  }
</style>
