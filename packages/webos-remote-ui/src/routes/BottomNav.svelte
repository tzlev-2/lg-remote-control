<script lang="ts">
  import type { TvTab } from 'app/contract';
  import { t } from '$lib/texts';
  import Icon, { type IconName } from './Icon.svelte';

  let { tabs, current, queueCount, onnavigate }: {
    tabs: TvTab[];
    current: TvTab;
    queueCount: number;
    onnavigate: (tab: TvTab) => void;
  } = $props();

  const items: Record<TvTab, { label: string; icon: IconName }> = {
    remote: { label: t.tabRemote, icon: 'remote' },
    apps: { label: t.tabApps, icon: 'apps' },
    music: { label: t.tabMusic, icon: 'music' },
    queue: { label: t.tabQueue, icon: 'queue' }
  };
</script>

<nav aria-label={t.tabs}>
  {#each tabs as tab (tab)}
    <button type="button" aria-pressed={tab === current}
      aria-label={tab === 'queue' && queueCount ? t.queueWithCount(queueCount) : undefined}
      onclick={() => onnavigate(tab)}>
      <span class="icon"><Icon name={items[tab].icon} size={20} />{#if tab === 'queue' && queueCount}<span class="count">{queueCount}</span>{/if}</span>
      <span>{items[tab].label}</span>
    </button>
  {/each}
</nav>

<style>
  nav {
    display: flex;
    gap: 0.25rem;
    padding: 0.25rem;
  }

  button {
    display: grid;
    justify-items: center;
    align-content: center;
    flex: 1;
    gap: 0.125rem;
    min-inline-size: 0;
    min-block-size: 3rem;
    padding: 0.125rem;
    border-radius: 0.75rem;
    background: transparent;
    color: var(--soft);
    font-size: 0.8125rem;
    line-height: 1.2;
    overflow-wrap: anywhere;
  }

  .icon { display: grid; place-items: center; position: relative; inline-size: 3.2rem; block-size: 1.75rem; border-radius: 1rem; }
  button[aria-pressed='true'] .icon { background: var(--key-down); }
  button[aria-pressed='true'] {
    color: var(--accent);
    font-weight: 650;
  }

  .count {
    position: absolute;
    left: -.35rem;
    top: -.1rem;
    font-size: .77rem;
    min-inline-size: 1rem;
    margin-inline-start: 0.2rem;
    padding-inline: 0.25rem;
    border-radius: 1rem;
    background: var(--accent);
    color: var(--accent-ink);
    font-variant-numeric: tabular-nums;
  }

  button[aria-pressed='true'] .count {
    background: var(--accent);
    color: var(--accent-ink);
  }
</style>
