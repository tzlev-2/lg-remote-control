<script lang="ts">
  import { onMount } from 'svelte';
  import { isValidIp, isValidMac, normalizeMac } from '$lib/network';
  import { remote } from '$lib/remote.svelte';
  import { t } from '$lib/texts';
  import { MANUAL_NAME, type Tv } from '$lib/tv-list';
  import Sheet from './Sheet.svelte';

  let { onclose }: { onclose: () => void } = $props();

  onMount(() => void remote.refreshList().catch(() => {}));

  const current = remote.selected?.id === MANUAL_NAME ? remote.selected : null;
  let ip = $state(current?.ip ?? '');
  let mac = $state(current?.mac ?? '');
  let key = $state(current?.key ?? '');
  let error = $state('');

  function choose(tv: Tv) {
    remote.select(tv);
    onclose();
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    const address = ip.trim();
    const normalized = normalizeMac(mac.trim());
    error = !isValidIp(address) ? t.manualIpBad : mac.trim() && !isValidMac(normalized) ? t.manualMacBad : '';
    if (error) return;
    remote.select({ id: MANUAL_NAME, name: MANUAL_NAME, ip: address, mac: mac.trim() ? normalized : undefined, key: key.trim() || undefined });
    onclose();
  }
</script>

<Sheet title={t.manual} {onclose}>
  {#if remote.found.length}
    <p>{t.found}</p>
    <ul aria-label={t.found}>
      {#each remote.found as tv (tv.id)}
        <li><button type="button" class="key" onclick={() => choose(tv)}><span>{tv.name}</span><small dir="ltr">{tv.ip}</small></button></li>
      {/each}
    </ul>
  {:else if remote.music}
    <p>{t.foundNone}</p>
  {/if}
  <details open={!!current || !remote.music}>
    <summary>{t.manualEnter}</summary>
    <form onsubmit={submit}>
      <label class="field"><span>{t.manualIp}</span><input bind:value={ip} dir="ltr" inputmode="decimal" autocomplete="off" /></label>
      <label class="field"><span>{t.manualMac}</span><input bind:value={mac} dir="ltr" autocomplete="off" /></label>
      <label class="field"><span>{t.manualKey}</span><input bind:value={key} dir="ltr" autocomplete="off" /></label>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      <button type="submit" class="key primary">{t.manualConnect}</button>
    </form>
  </details>
  <button type="button" class="key" onclick={onclose}>{t.cancel}</button>
</Sheet>

<style>
  ul,
  form {
    display: grid;
    gap: 0.75rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  ul .key {
    justify-content: space-between;
    inline-size: 100%;
    font-weight: 600;
  }

  small,
  p {
    margin: 0;
    color: var(--soft);
    font-weight: 400;
  }

  summary {
    min-block-size: 2.75rem;
    align-content: center;
    cursor: pointer;
  }
</style>
