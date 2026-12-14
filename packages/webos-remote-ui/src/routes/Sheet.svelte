<script lang="ts">
  import type { Snippet } from 'svelte';
  import { t } from '$lib/texts';
  import Icon from './Icon.svelte';

  type Props = { title: string; onclose: () => void; children: Snippet; dismissButton?: boolean };
  let { title, onclose, children, dismissButton = false }: Props = $props();

  function open(node: HTMLDialogElement) {
    node.showModal();
  }

  function onclick(event: MouseEvent) {
    if (event.target === event.currentTarget) onclose();
  }
</script>

<!-- Escape סוגר דרך אירוע close של dialog; הלחיצה כאן היא רק על הרקע. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog {@attach open} aria-label={title} {onclose} {onclick}>
  <div>
    <header>
      <h2>{title}</h2>
      {#if dismissButton}
        <button type="button" class="key" aria-label={t.close} onclick={onclose}><Icon name="close" size={20} /></button>
      {/if}
    </header>
    {@render children()}
  </div>
</dialog>

<style>
  dialog {
    inline-size: min(100%, 28rem);
    max-inline-size: none;
    margin: auto auto 0;
    padding: 0;
    border: 0;
    border-radius: 1.5rem 1.5rem 0 0;
    background: var(--surface);
    color: inherit;
  }

  dialog::backdrop {
    background: rgb(5 20 22 / 0.55);
  }

  div {
    display: grid;
    gap: 0.75rem;
    padding-block: 1.25rem calc(1.25rem + env(safe-area-inset-bottom));
    padding-inline: max(1.25rem, env(safe-area-inset-left), env(safe-area-inset-right));
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  header button {
    min-block-size: 2.75rem;
    inline-size: 2.75rem;
    padding: 0;
  }

  h2 {
    margin: 0;
    font-size: 1.2rem;
    font-weight: 600;
  }

  @media (min-width: 48rem) {
    dialog {
      margin: auto;
      border-radius: 1.5rem;
    }
  }
</style>
