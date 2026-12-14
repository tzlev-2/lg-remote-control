<script lang="ts">
  import { SCREEN_TEXT_LIMIT } from 'app/contract';
  import { onMount } from 'svelte';
  import { remote } from '$lib/remote.svelte';
  import { t } from '$lib/texts';
  import { screenMessageUrl } from './screen-message';
  import Sheet from './Sheet.svelte';

  let { onclose }: { onclose: () => void } = $props();
  let text = $state('');
  let fullScreen = $state(false);
  let busy = $state(false);
  let error = $state('');
  const tooLong = $derived(fullScreen && text.length > SCREEN_TEXT_LIMIT);
  const lifetime = new AbortController();
  const openErrors = { invalid: t.pageInvalid, unavailable: t.pageBrowserUnavailable, failed: t.actionFailed };

  onMount(() => () => lifetime.abort());

  function close() {
    lifetime.abort();
    onclose();
  }

  function selectMode(full: boolean) {
    fullScreen = full;
    error = '';
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const connection = remote.connectionId;
    const tv = remote.selected;
    if (busy || connection === null || !tv || !text.trim() || tooLong) return;
    const active = () => !lifetime.signal.aborted && connection === remote.connectionId;
    busy = true;
    error = '';
    try {
      if (!fullScreen) {
        if (await remote.showMessage(text.trim()) && active()) close();
        return;
      }

      const url = await screenMessageUrl(tv.id, { text }, lifetime.signal);
      if (!active()) return;
      const result = await remote.openPage(url, lifetime.signal);
      if (!active()) return;
      if (result === 'opened') close();
      else if (result !== 'disconnected' && result !== 'cancelled') error = openErrors[result];
    } catch (cause) {
      if (active()) error = cause instanceof Error && cause.message ? cause.message : t.messageScreenFailed;
    } finally {
      if (active()) busy = false;
    }
  }

  async function remove() {
    if (busy) return;
    busy = true;
    error = '';
    const removed = await remote.closePage();
    if (lifetime.signal.aborted) return;
    busy = false;
    if (removed) close();
    else error = t.actionFailed;
  }
</script>

<Sheet title={t.message} onclose={close}>
  <div class="modes" role="group" aria-label={t.messageMode}>
    <button type="button" class="key" aria-pressed={!fullScreen} disabled={busy} onclick={() => selectMode(false)}>{t.messageShort}</button>
    <button type="button" class="key" aria-pressed={fullScreen} disabled={busy} onclick={() => selectMode(true)}>{t.messageFullScreen}</button>
  </div>
  <form onsubmit={submit}>
    <label class="field">
      <span>{t.messageLabel}</span>
      {#if fullScreen}
        <textarea bind:value={text} dir="auto" maxlength={SCREEN_TEXT_LIMIT} rows="4" disabled={busy}></textarea>
      {:else}
        <input bind:value={text} dir="auto" autocomplete="off" disabled={busy} />
      {/if}
    </label>
    {#if error || tooLong}<p role="alert">{error || t.messageTooLong(SCREEN_TEXT_LIMIT)}</p>{/if}
    <button type="submit" class="key primary" disabled={busy || !text.trim() || tooLong}>{t.messageSend}</button>
    {#if fullScreen}
      <button type="button" class="key" disabled={busy} onclick={remove}>{t.messageRemove}</button>
    {/if}
    <button type="button" class="key" onclick={close}>{t.cancel}</button>
  </form>
</Sheet>

<style>
  form {
    display: grid;
    gap: 0.75rem;
  }

  .modes {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.5rem;
  }

  textarea {
    inline-size: 100%;
    padding: 0.65rem 0.9rem;
    border: 1px solid var(--line);
    border-radius: 0.75rem;
    background: var(--key);
    color: inherit;
    font: inherit;
    resize: vertical;
  }

  p {
    margin: 0;
  }
</style>
