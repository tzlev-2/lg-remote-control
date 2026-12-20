<script lang="ts">
  import { t } from '$lib/texts';
  import Icon from './Icon.svelte';

  let { showScreen, onscreen, onkeyboard, onmessage, onpage }: {
    showScreen: boolean;
    onscreen: () => void;
    onkeyboard: () => void;
    onmessage: () => void;
    onpage: () => void;
  } = $props();
</script>

<div class="tools">
  <button type="button" class="key" aria-label={t.screen} aria-pressed={showScreen} onclick={onscreen}>
    <Icon name="screen" />{t.viewing}
  </button>
  <button type="button" class="key" onclick={onkeyboard}><Icon name="keyboard" />{t.keyboard}</button>
  <button type="button" class="key" onclick={onmessage}><Icon name="message" />{t.message}</button>
  <button type="button" class="key" aria-label={t.openPage} onclick={onpage}><Icon name="page" />{t.pageShort}</button>
</div>

<style>
  .tools {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.5rem;
    inline-size: 100%;
    max-inline-size: 25rem;
    margin-inline: auto;
  }

  .key {
    flex-direction: column;
    gap: 0.1rem;
    min-block-size: 3.6rem;
    font-weight: 600;
    padding-block: .2rem;
    padding-inline: 0.25rem;
    background: var(--surface);
    font-size: 0.85rem;
  }

  .key[aria-pressed='true'] {
    background: var(--accent);
    color: var(--accent-ink);
  }
</style>
