<script lang="ts">
  import { page } from '$app/state';
  import { onDestroy } from 'svelte';
  import { isValidIp, isValidMac, normalizeMac } from '$lib/network';
  import { remote } from '$lib/remote.svelte';
  import { t } from '$lib/texts';
  import { addTv, type Tv } from '$lib/tv-list';

  let { choose }: { choose: (tv: Tv) => void } = $props();
  let active = true;
  onDestroy(() => { active = false; });
  let ip = $state('');
  let mac = $state('');
  let name = $state('');
  let error = $state('');
  let busy = $state(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const address = ip.trim();
    const macText = mac.trim() && normalizeMac(mac.trim());
    error = !isValidIp(address) ? t.manualIpBad : macText && !isValidMac(macText) ? t.manualMacBad : '';
    if (error || busy) return;
    busy = true;
    const path = page.url.pathname;
    try {
      const id = await addTv({ ip: address, mac: macText || undefined, name: name.trim() || undefined });
      await remote.refreshList();
      const tv = remote.tvs.find((item) => item.id === id);
      if (active && tv && page.url.pathname === path) choose(tv);
    } catch (problem) {
      error = problem instanceof Error && /[א-ת]/.test(problem.message) ? problem.message : t.saveFailed;
    }
    busy = false;
  }
</script>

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

<style>
  details {
    padding: 0 0.9rem;
    border-radius: 1.25rem;
    background: var(--surface);
  }

  form {
    display: grid;
    gap: .6rem;
    padding-block-end: 0.9rem;
  }

  summary {
    min-block-size: 3.25rem;
    align-content: center;
    cursor: pointer;
    text-align: center;
    color: var(--accent);
    font-weight: 650;
  }
</style>
