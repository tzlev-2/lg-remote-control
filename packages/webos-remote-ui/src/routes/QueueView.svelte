<script lang="ts">
  import { clockText, music } from '$lib/music.svelte';
  import { t } from '$lib/texts';
  import { remote } from '$lib/remote.svelte';
  import { goToTv } from '$lib/ui-navigation';
  import Art from './Art.svelte';
  import Icon from './Icon.svelte';

  const entries = $derived(music.player.entries);
</script>

{#if !entries.length}
  <header class="empty"><Icon name="queue" size={42} /><h2>{t.queueEmpty}</h2><p>{t.queueHint}</p></header>
  <button type="button" class="key primary" onclick={() => remote.selected && goToTv(remote.selected.id, 'music')}>{t.chooseSongs}</button>
{:else}
  <header>
    <div>
      <h2>{t.queueTitle}</h2>
      <small>{t.trackCount(entries.length)} · {music.active ? music.player.phase === 'paused' ? t.paused : t.playing : t.queueStopped}</small>
    </div>
    <button type="button" class="key clear" disabled={music.running} onclick={() => (music.prompt = { kind: 'clear' })}><Icon name="trash" size={20}/>{t.queueClear}</button>
  </header>
  {#if !music.active}
    <button type="button" class="key primary" disabled={music.running} onclick={() => music.jump(music.current?.key ?? entries[0].key)}><Icon name="play" />{t.queueStart}</button>
  {/if}
  <ol>
    {#each entries as entry, index (entry.key)}
      <li class:current={music.active && entry.key === music.player.current}>
        <button
          type="button"
          class="row"
          aria-current={music.active && entry.key === music.player.current ? 'true' : undefined}
          disabled={music.running} onclick={() => music.jump(entry.key)}
        >
          <Art url={entry.art} icon="music" />
          <span>
            <bdi>{entry.title}</bdi>
            {#if music.active && entry.key === music.player.current}
              <small>{music.player.phase === 'paused' ? t.paused : t.nowPlaying}</small>
            {:else if entry.duration}<small>{clockText(entry.duration)}</small>{/if}
          </span>
        </button>
        <button type="button" class="tool" aria-label="{t.moveUp}: {entry.title}" title={t.moveUp} disabled={music.running || index === 0} onclick={() => music.command('move', { key: entry.key, to: index - 1 })}><Icon name="up" size={20} /></button>
        <button type="button" class="tool" aria-label="{t.moveDown}: {entry.title}" title={t.moveDown} disabled={music.running || index === entries.length - 1} onclick={() => music.command('move', { key: entry.key, to: index + 1 })}><Icon name="down" size={20} /></button>
        <button type="button" class="tool" aria-label="{t.remove}: {entry.title}" title={t.remove} disabled={music.running} onclick={() => music.remove(entry.key, entry.title)}><Icon name="close" size={18} /></button>
      </li>
    {/each}
  </ol>
{/if}

<style>
  header { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
  h2 { margin: 0; font-size: 1.4rem; }
  .clear { background: transparent; color: var(--danger); padding-inline: .5rem; }
  .row span { display: grid; font-weight: 650; }
  .row :global(.art) { inline-size: 2.5rem; }

  .empty { margin-block: 3rem 1rem; flex-direction: column; }
  p {
    margin: 0;
    color: var(--soft);
    text-align: center;
  }

  ol {
    margin: 0;
    padding: 0;
    border-radius: 1.25rem;
    background: var(--surface);
    list-style: none;
    overflow: hidden;
  }

  li {
    display: flex;
    align-items: center;
    padding-inline-end: 0.25rem;
  }

  li + li {
    border-block-start: 1px solid var(--line);
  }

  .current {
    background: var(--key-down);
    font-weight: 600;
  }

  .row {
    flex: 1;
    display: flex;
    align-items: center;
    gap: .55rem;
    min-inline-size: 0;
    min-block-size: 3.75rem;
    align-content: center;
    padding: 0.5rem 0.6rem;
    background: transparent;
    text-align: start;
    overflow-wrap: anywhere;
    line-height: 1.3;
  }

  .row:focus-visible,
  .tool:focus-visible {
    outline-offset: -3px;
  }

  small {
    color: var(--soft);
    font-weight: 400;
  }

  .tool {
    display: grid;
    place-items: center;
    inline-size: 2.75rem;
    block-size: 2.75rem;
    padding: 0;
    border-radius: 0.8rem;
    background: transparent;
    color: var(--soft);
  }

  .tool:active:not(:disabled) {
    background: var(--key);
  }
</style>
