<script lang="ts">
  import { onMount } from 'svelte';
  import { install } from '$lib/install.svelte';
  import { isValidIp, isValidMac, normalizeMac } from '$lib/network';
  import { remote } from '$lib/remote.svelte';
  import { t } from '$lib/texts';
  import { addTv, moveTv, type Tv } from '$lib/tv-list';
  import EditTvSheet from './EditTvSheet.svelte';
  import Icon from './Icon.svelte';

  let { onclose }: { onclose: () => void } = $props();

  const listed = $derived(remote.tvs.filter((tv) => !tv.dlnaOnly));
  let editing = $state<Tv | null>(null);
  let ip = $state('');
  let mac = $state('');
  let name = $state('');
  let error = $state('');
  let busy = $state(false);

  onMount(() => {
    scrollTo(0, 0);
    void remote.refreshList().catch(() => {});
  });

  function choose(tv: Tv) {
    remote.select(tv);
    onclose();
  }

  async function move(tv: Tv, to: number) {
    if (busy) return;
    busy = true;
    try {
      await moveTv(tv, to);
      await remote.refreshList();
    } catch {
      remote.notify(t.saveFailed);
    }
    busy = false;
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const address = ip.trim();
    const macText = mac.trim() && normalizeMac(mac.trim());
    error = !isValidIp(address) ? t.manualIpBad : macText && !isValidMac(macText) ? t.manualMacBad : '';
    if (error || busy) return;
    busy = true;
    try {
      const id = await addTv({ ip: address, mac: macText || undefined, name: name.trim() || undefined });
      await remote.refreshList();
      const tv = remote.tvs.find((item) => item.id === id);
      if (tv) choose(tv);
    } catch (problem) {
      error = problem instanceof Error && /[א-ת]/.test(problem.message) ? problem.message : t.saveFailed;
    }
    busy = false;
  }
</script>

<main>
  <header>
    <button type="button" class="back" aria-label={t.backToRemote} title={t.backToRemote} onclick={onclose}><Icon name="right" /></button>
    <h1>{t.settings}</h1>
  </header>

  <section aria-labelledby="my-tvs">
    <h2 id="my-tvs">{t.myTvs}</h2>
    {#if listed.length}
      <ul>
        {#each listed as tv, index (tv.id)}
          <li>
            <button type="button" class="row" aria-label="{t.editTv}: {tv.name}" onclick={() => (editing = tv)}>
              <bdi>{tv.name}</bdi>
              <small><bdi dir="ltr">{tv.ip}</bdi></small>
            </button>
            <button type="button" class="tool" aria-label="{t.moveUp}: {tv.name}" title={t.moveUp} disabled={busy || index === 0} onclick={() => move(tv, index - 1)}><Icon name="up" size={20} /></button>
            <button type="button" class="tool" aria-label="{t.moveDown}: {tv.name}" title={t.moveDown} disabled={busy || index === listed.length - 1} onclick={() => move(tv, index + 1)}><Icon name="down" size={20} /></button>
            <button type="button" class="tool" aria-hidden="true" tabindex="-1" onclick={() => (editing = tv)}><Icon name="edit" size={20} /></button>
          </li>
        {/each}
      </ul>
      <p>{t.myTvsHint}</p>
    {:else}
      <p>{t.myTvsNone}</p>
    {/if}
  </section>

  <section aria-labelledby="add-tv">
    <h2 id="add-tv">{t.addTv}</h2>
    {#if remote.found.length}
      <ul aria-label={t.found}>
        {#each remote.found as tv (tv.id)}
          <li>
            <button type="button" class="row" onclick={() => choose(tv)}>
              <bdi>{tv.name}</bdi>
              <small><bdi dir="ltr">{tv.ip}</bdi></small>
            </button>
            <span class="tool"><Icon name="plus" size={20} /></span>
          </li>
        {/each}
      </ul>
      <p>{t.foundHint}</p>
    {:else if remote.music}
      <p>{t.foundNone}</p>
    {/if}
    <details>
      <summary>{t.manualEnter}</summary>
      <form onsubmit={submit}>
        <label class="field"><span>{t.manualName}</span><input bind:value={name} maxlength="40" autocomplete="off" /></label>
        <label class="field"><span>{t.manualIp}</span><input bind:value={ip} dir="ltr" inputmode="decimal" autocomplete="off" /></label>
        <label class="field"><span>{t.manualMac}</span><input bind:value={mac} dir="ltr" autocomplete="off" /></label>
        {#if error}<p class="error" role="alert">{error}</p>{/if}
        <button type="submit" class="key primary" disabled={busy}>{t.manualAdd}</button>
      </form>
    </details>
  </section>

  <section aria-labelledby="app">
    <h2 id="app">{t.app}</h2>
    <p class:installed={install.state === 'installed'}>
      {#if install.state === 'installed'}<Icon name="check" size={20} />{/if}{t.installHint[install.state]}
    </p>
    {#if install.state === 'button'}
      <button type="button" class="key primary" onclick={() => install.run()}>{t.install}</button>
    {/if}
  </section>
</main>

{#if editing}
  <EditTvSheet tv={editing} onclose={() => (editing = null)} />
{/if}

<style>
  main {
    display: grid;
    align-content: start;
    gap: 1.25rem;
    inline-size: min(100%, 27rem);
    min-block-size: 100dvh;
    margin-inline: auto;
    padding: 0.75rem 1rem calc(1.5rem + env(safe-area-inset-bottom));
  }

  header {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .back {
    display: grid;
    place-items: center;
    inline-size: 2.9rem;
    block-size: 2.9rem;
    padding: 0;
    border-radius: 0.9rem;
    background: var(--surface);
  }

  h1 {
    margin: 0;
    font-size: 1.3rem;
  }

  h2 {
    margin: 0;
    font-size: 1rem;
    font-weight: 600;
  }

  section,
  form {
    display: grid;
    gap: 0.6rem;
  }

  p {
    margin: 0;
  }

  p:not(.error) {
    color: var(--soft);
  }

  .installed {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .installed :global(svg) {
    color: var(--accent);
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
    padding-inline-end: 0.25rem;
  }

  li + li {
    border-block-start: 1px solid var(--line);
  }

  .row {
    flex: 1;
    display: grid;
    min-inline-size: 0;
    min-block-size: 3.75rem;
    align-content: center;
    padding: 0.5rem 0.9rem;
    background: transparent;
    text-align: start;
    overflow-wrap: anywhere;
    line-height: 1.3;
  }

  /* שם באנגלית נצמד לימין כמו השאר. */
  .row > bdi {
    justify-self: start;
  }

  .row:focus-visible,
  .tool:focus-visible {
    outline-offset: -3px;
  }

  small {
    color: var(--soft);
  }

  .tool {
    display: grid;
    place-items: center;
    flex: none;
    inline-size: 2.75rem;
    block-size: 2.75rem;
    padding: 0;
    border-radius: 0.8rem;
    background: transparent;
    color: var(--soft);
  }

  button.tool:active:not(:disabled) {
    background: var(--key);
  }

  .tool:disabled {
    opacity: 0.3;
  }

  details {
    padding: 0 0.9rem;
    border-radius: 1.25rem;
    background: var(--surface);
  }

  form {
    padding-block-end: 0.9rem;
  }

  summary {
    min-block-size: 3.25rem;
    align-content: center;
    cursor: pointer;
  }
</style>
