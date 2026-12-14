<script lang="ts">
  import { SCREEN_TEXT_LIMIT } from 'app/contract';
  import { onMount } from 'svelte';
  import { loadMessageHistory, rememberMessage } from '$lib/message-history';
  import { remote } from '$lib/remote.svelte';
  import { t } from '$lib/texts';
  import { screenMessageUrl } from './screen-message';
  import Sheet from './Sheet.svelte';

  let { onclose }: { onclose: () => void } = $props();
  let text = $state('');
  let history = $state<string[]>([]);
  let busy = $state(false);
  let error = $state('');
  const canSend = $derived(!busy && !!text.trim() && text.length <= SCREEN_TEXT_LIMIT);
  const fieldId = $props.id();
  const lifetime = new AbortController();
  const openErrors = { invalid: t.pageInvalid, unavailable: t.pageBrowserUnavailable, failed: t.actionFailed };

  onMount(() => {
    history = loadMessageHistory();
    return () => lifetime.abort();
  });

  function close() {
    lifetime.abort();
    onclose();
  }

  async function send(fullScreen: boolean) {
    const connection = remote.connectionId;
    const tv = remote.selected;
    if (!canSend || lifetime.signal.aborted || connection === null || !tv) return;
    if (fullScreen && remote.browserBusy) return;

    const active = () => !lifetime.signal.aborted && connection === remote.connectionId;
    const message = fullScreen ? text : text.trim();
    busy = true;
    error = '';
    try {
      if (fullScreen) {
        const url = await screenMessageUrl(tv.id, { text: message }, lifetime.signal);
        if (!active()) return;
        const result = await remote.openPage(url, lifetime.signal, { kind: 'message' });
        if (result !== 'opened') {
          if (active() && result !== 'disconnected' && result !== 'cancelled') error = openErrors[result];
          return;
        }
      } else if (!(await remote.showMessage(message))) {
        if (active()) error = t.actionFailed;
        return;
      }

      if (connection !== remote.connectionId) return;
      rememberMessage(message);
      if (active()) close();
    } catch (cause) {
      if (active()) error = cause instanceof Error && cause.message ? cause.message : t.messageScreenFailed;
    } finally {
      if (active()) busy = false;
    }
  }
</script>

<Sheet title={t.message} onclose={close} dismissButton>
  <div class="field">
    <label for={fieldId}>{t.messageLabel}</label>
    <textarea id={fieldId} aria-describedby={`${fieldId}-count`} bind:value={text} dir="auto" maxlength={SCREEN_TEXT_LIMIT} rows="4" disabled={busy}></textarea>
    <span id={`${fieldId}-count`} class="count" dir="ltr">{text.length}/{SCREEN_TEXT_LIMIT}</span>
  </div>

  {#if error}<p role="alert">{error}</p>{/if}
  <div class="actions">
    <button type="button" class="key" disabled={!canSend} onclick={() => send(false)}>{t.messageShort}</button>
    <button type="button" class="key primary" disabled={!canSend || remote.browserBusy} onclick={() => send(true)}>{t.messageFullScreen}</button>
  </div>

  {#if history.length}
    <section aria-label={t.messageHistory}>
      <h3>{t.messageHistory}</h3>
      <ul>
        {#each history as message (message)}
          <li>
            <button type="button" class="key" dir="auto" disabled={busy} onclick={() => { text = message; error = ''; }}>
              {message}
            </button>
          </li>
        {/each}
      </ul>
    </section>
  {/if}
</Sheet>

<style>
  label {
    color: var(--soft);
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

  .count {
    justify-self: end;
    font-variant-numeric: tabular-nums;
  }

  .actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.5rem;
  }

  h3, ul, p {
    margin: 0;
  }

  h3 {
    margin-block-end: 0.35rem;
    font-size: 1rem;
  }

  ul {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    max-block-size: 25dvh;
    overflow: auto;
    padding: 0;
    list-style: none;
  }

  li {
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  li button {
    display: block;
    max-inline-size: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: pre;
    font-size: 0.875rem;
  }
</style>
