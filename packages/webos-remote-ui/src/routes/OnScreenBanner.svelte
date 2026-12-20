<script lang="ts">
  import { remote } from '$lib/remote.svelte';
  import { t } from '$lib/texts';
  import Icon from './Icon.svelte';

  let {
    height = $bindable(0),
    browserInForeground = false,
    onclose = () => void remote.closePage()
  }: { height?: number; browserInForeground?: boolean; onclose?: () => void } = $props();
</script>

{#if remote.onScreen || browserInForeground}
  <div class="banner" bind:offsetHeight={height}>
    <Icon name="screen" size={18} />
    <p role="status">
      {#if remote.onScreen}
        {t.onScreenLaunch}
        {#if remote.onScreen.kind === 'message'}
          <strong>{t.onScreenMessage}</strong>
        {:else}
          <strong>{t.onScreenPage} <bdi>{remote.onScreen.title}</bdi></strong>
        {/if}
      {:else}
        <strong>{t.onScreenBrowser}</strong>
      {/if}
    </p>
    <button type="button" disabled={remote.browserBusy} onclick={onclose}>{t.onScreenCloseBrowser}</button>
  </div>
{/if}

<style>
  .banner {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.5rem;
    padding: 0.2rem 0.75rem;
    border: 1px solid light-dark(#f0d27a, #765b29);
    border-radius: 0.875rem;
    background: light-dark(#fff4d6, #382d17);
    color: light-dark(#142226, #ffe2a1);
    font-size: 0.875rem;
  }

  p {
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  button {
    min-block-size: 2.75rem;
    padding: 0.25rem 0.65rem;
    border: 0;
    border-radius: 0.625rem;
    background: light-dark(#142226, #ffe2a1);
    color: light-dark(#fff, #382d17);
    font-size: inherit;
  }
</style>
