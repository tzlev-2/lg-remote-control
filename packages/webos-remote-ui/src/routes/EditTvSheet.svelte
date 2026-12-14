<script lang="ts">
  import { page } from '$app/state';
  import { remote } from '$lib/remote.svelte';
  import { t } from '$lib/texts';
  import { removeTv, renameTv, type Tv } from '$lib/tv-list';
  import Sheet from './Sheet.svelte';

  let { tv, onclose }: { tv: Tv; onclose: () => void } = $props();

  // svelte-ignore state_referenced_locally
  let name = $state(tv.name);
  let asking = $state(false);
  let busy = $state(false);

  async function run(action: () => Promise<unknown>) {
    if (busy) return;
    busy = true;
    const path = page.url.pathname;
    try {
      await action();
      await remote.refreshList().catch(() => {});
    } catch {
      remote.notify(t.saveFailed);
    }
    if (page.url.pathname === path) onclose();
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (name.trim()) void run(() => renameTv(tv, name.trim()));
  }

  const remove = () =>
    run(async () => {
      await removeTv(tv);
      if (remote.selected?.id === tv.id) remote.disconnect();
    });
</script>

{#if asking}
  <Sheet title={t.removeTvAsk(tv.name)} {onclose}>
    <p>{t.removeTvHint}</p>
    <button type="button" class="key danger" disabled={busy} onclick={remove}>{t.removeTv}</button>
    <button type="button" class="key" onclick={onclose}>{t.cancel}</button>
  </Sheet>
{:else}
  <Sheet title={t.editTv} {onclose}>
    <form onsubmit={submit}>
      <label class="field"><span>{t.tvName}</span><input bind:value={name} maxlength="40" autocomplete="off" /></label>
      <button type="submit" class="key primary" disabled={busy || !name.trim()}>{t.save}</button>
    </form>
    <button type="button" class="key remove" onclick={() => (asking = true)}>{t.removeTv}</button>
    <button type="button" class="key" onclick={onclose}>{t.cancel}</button>
  </Sheet>
{/if}

<style>
  form {
    display: grid;
    gap: 0.75rem;
  }

  p {
    margin: 0;
    color: var(--soft);
  }

  .remove {
    color: var(--danger);
  }
</style>
