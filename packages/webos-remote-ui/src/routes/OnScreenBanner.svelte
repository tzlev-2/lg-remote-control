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
    padding: 0.35rem 0.75rem;
    border: 1px solid #f0d27a;
    border-radius: 0.875rem;
    background: #fff4d6;
    color: #142226;
    font-size: 0.875rem;
  }

  p {
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  button {
    min-block-size: 2.25rem;
    padding: 0.25rem 0.65rem;
    border: 0;
    border-radius: 0.625rem;
    background: #142226;
    color: #fff;
    font-size: inherit;
  }
</style>
