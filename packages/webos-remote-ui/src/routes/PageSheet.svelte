<script lang="ts">
  import type { SavedPage } from 'app/contract';
  import { onMount } from 'svelte';
  import { remote } from '$lib/remote.svelte';
  import { fetchSavedPages } from '$lib/saved-pages';
  import { t } from '$lib/texts';
  import Sheet from './Sheet.svelte';

  let { onclose }: { onclose: () => void } = $props();
  let address = $state('');
  let pages = $state<SavedPage[] | null>(null);
  let loadFailed = $state(false);
  let busy = $state(false);
  let error = $state('');
  const lifetime = new AbortController();

  const openErrors = {
    invalid: t.pageInvalid,
    unavailable: t.pageBrowserUnavailable,
    failed: t.actionFailed
  };

  onMount(() => {
    void fetchSavedPages(lifetime.signal).then(
      (saved) => { pages = saved; },
      () => { if (!lifetime.signal.aborted) loadFailed = true; }
    );
    return () => lifetime.abort();
  });

  async function open(url: string) {
    if (busy) return;
    busy = true;
    error = '';
    const result = await remote.openPage(url, lifetime.signal);
    if (lifetime.signal.aborted) return;
    busy = false;
    if (result === 'opened') onclose();
    else if (result !== 'disconnected' && result !== 'cancelled') error = openErrors[result];
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    void open(address);
  }

  async function closePage() {
    if (busy) return;
    busy = true;
    error = '';
    const closed = await remote.closePage();
    if (lifetime.signal.aborted) return;
    busy = false;
    if (closed) onclose();
    else error = t.actionFailed;
  }
</script>

<Sheet title={t.openPage} {onclose}>
  <form onsubmit={submit} novalidate>
    <label class="field">
      <span>{t.pageAddress}</span>
      <input type="url" bind:value={address} dir="ltr" autocomplete="off" disabled={busy} />
    </label>
    <button type="submit" class="key primary" disabled={busy || !address.trim()}>{t.pageOpen}</button>
  </form>

  {#if error}<p role="alert">{error}</p>{/if}

  <section aria-label={t.savedPages}>
    <h3>{t.savedPages}</h3>
    {#if loadFailed}
      <p role="status">{t.savedPagesFailed}</p>
    {:else if pages === null}
      <p role="status">{t.savedPagesLoading}</p>
    {:else if pages.length === 0}
      <p>{t.savedPagesEmpty}</p>
    {:else}
      <ul>
        {#each pages as page (page)}
          <li><button type="button" class="key" dir="auto" disabled={busy} onclick={() => open(page.url)}>{page.name}</button></li>
        {/each}
      </ul>
    {/if}
  </section>

  <button type="button" class="key" disabled={busy} onclick={closePage}>{t.pageClose}</button>
  <button type="button" class="key" onclick={onclose}>{t.close}</button>
</Sheet>

<style>
  form, section, ul {
    display: grid;
    gap: 0.5rem;
  }

  h3, p, ul {
    margin: 0;
  }

  h3 {
    font-size: 1rem;
  }

  ul {
    padding: 0;
    list-style: none;
    max-block-size: 30dvh;
    overflow: auto;
  }

  li .key {
    inline-size: 100%;
    overflow-wrap: anywhere;
  }
</style>
