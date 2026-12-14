<script lang="ts">
  import { remote } from '$lib/remote.svelte';
  import type { Tv } from '$lib/tv-list';
  import { t } from '$lib/texts';
  import Icon from './Icon.svelte';

  let {
    selectedId, onpick, onsettings
  }: { selectedId?: string; onpick: (tv: Tv) => void; onsettings: () => void } = $props();

  /** מעל ארבעה מסכים השורה נגללת, והמסך שנבחר נשאר גלוי. */
  const many = $derived(remote.tvs.length > 4);

  function reveal(selected: boolean) {
    return (node: HTMLElement) => {
      if (selected) node.scrollIntoView({ block: 'nearest', inline: 'center' });
    };
  }
</script>

<div class="bar">
  <nav aria-label={t.pickTv} class:many>
    {#each remote.tvs as tv (tv.id)}
      <button type="button" aria-pressed={selectedId === tv.id} {@attach reveal(selectedId === tv.id)} onclick={() => onpick(tv)}>
        {tv.name}
      </button>
    {/each}
  </nav>
  <button type="button" class="settings" aria-label={t.settings} title={t.settings} onclick={onsettings}><Icon name="gear" /></button>
</div>

<style>
  .bar,
  nav {
    display: flex;
    gap: 0.4rem;
  }

  nav {
    flex: 1;
    min-inline-size: 0;
  }

  .many {
    overflow-x: auto;
    border-radius: 0.9rem;
    scrollbar-width: none;
  }

  button {
    flex: 1;
    min-block-size: 2.9rem;
    padding: 0 0.4rem;
    border-radius: 0.9rem;
    background: var(--surface);
    line-height: 1.15;
  }

  .many button {
    flex: 0 0 auto;
    inline-size: 5.25rem;
  }

  nav button {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }

  button:focus-visible {
    outline-offset: -3px;
  }

  button[aria-pressed='true'] {
    background: var(--accent);
    color: var(--accent-ink);
    font-weight: 600;
  }

  /* בטלפון כל מילה בשורה משלה, כדי ששמות כל המסכים ייראו אותו דבר. */
  @media (max-width: 30rem) {
    button {
      min-block-size: 3.25rem;
      word-spacing: 100vw;
    }
  }

  .settings {
    flex: 0 0 2.9rem;
    display: grid;
    place-items: center;
    padding: 0;
  }
</style>
