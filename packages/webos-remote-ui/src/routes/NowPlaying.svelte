<script lang="ts">
  import { clockText, music } from '$lib/music.svelte';
  import { t } from '$lib/texts';
  import Art from './Art.svelte';
  import Icon from './Icon.svelte';

  let expanded = $state(false);
  let dragging = $state<number | null>(null);
  const detailsId = $props.id();
  const trackId = `${detailsId}-track`;
  const player = $derived(music.player);
  const position = $derived(dragging ?? player.position);
  const last = $derived(player.entries.at(-1)?.key === player.current);

  function toggle() {
    expanded = !expanded;
    dragging = null;
  }

  async function seek() {
    if (dragging !== null) await music.command('seek', { seconds: dragging });
    dragging = null;
  }
</script>

<aside aria-label={t.nowPlaying}>
  {#if music.running}
    <div class="line feedback">
      <span class="spinner" aria-hidden="true"></span>
      <span class="text" role="status">{t.stage[player.stage]}</span>
      <button type="button" class="key" onclick={() => music.command('cancel')}>{t.cancel}</button>
    </div>
  {:else if music.failure}
    <div class="line feedback">
      <span class="text" role="alert">{music.failure}</span>
      <button type="button" class="key" onclick={() => (music.dismissed = true)}>{t.close}</button>
    </div>
  {:else}
    <div class="line">
      <button type="button" class="summary" aria-label={expanded ? t.collapsePlayer : t.expandPlayer}
        aria-expanded={expanded} aria-controls={detailsId} aria-describedby={trackId} onclick={toggle}>
        <Icon name={expanded ? 'down' : 'up'} size={18} />
        <span class="text">
          <bdi id={trackId}>{music.current?.title ?? t.nowPlaying}</bdi>
          {#if expanded && music.current?.artist}<small><bdi>{music.current.artist}</bdi></small>{/if}
        </span>
      </button>
      <div class="buttons" dir="ltr">
        <button type="button" aria-label={t.previous} title={t.previous} onclick={() => music.command('previous')}><Icon name="previous" size={20} /></button>
        {#if player.phase === 'paused'}
          <button type="button" class="main" aria-label={t.play} title={t.play} onclick={() => music.command('resume')}><Icon name="play" size={20} /></button>
        {:else}
          <button type="button" class="main" aria-label={t.pause} title={t.pause} onclick={() => music.command('pause')}><Icon name="pause" size={20} /></button>
        {/if}
        <button type="button" aria-label={t.next} title={t.next} disabled={last} onclick={() => music.command('next')}><Icon name="next" size={20} /></button>
      </div>
    </div>
    <div id={detailsId} hidden={!expanded}>
      {#if expanded}
        <div class="details">
          <Art url={music.current?.art} icon="music" />
          {#if player.duration}
            <div class="time" dir="ltr">
              <small>{clockText(position)}</small>
              <input
                type="range"
                min="0"
                max={Math.floor(player.duration)}
                value={Math.floor(position)}
                aria-label={t.seek}
                aria-valuetext={clockText(position)}
                oninput={(event) => (dragging = event.currentTarget.valueAsNumber)}
                onchange={seek}
              />
              <small>{clockText(player.duration)}</small>
            </div>
          {/if}
          <button type="button" class="key stop" onclick={() => music.command('stop')}><Icon name="stop" size={20} />{t.stop}</button>
        </div>
      {/if}
    </div>
  {/if}
</aside>

<style>
  aside {
    padding: 0.25rem 0.5rem;
    border-block-end: 1px solid var(--line);
  }

  .line,
  .details {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    min-block-size: 2.75rem;
  }

  .summary {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 0.375rem;
    min-inline-size: 0;
    min-block-size: 2.75rem;
    padding-inline: 0.25rem;
    border-radius: 0.7rem;
    background: transparent;
    text-align: start;
  }

  .text {
    flex: 1;
    display: grid;
    min-inline-size: 0;
    line-height: 1.3;
  }

  .summary bdi {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    color: var(--soft);
    font-variant-numeric: tabular-nums;
    min-inline-size: 0;
  }

  .buttons {
    display: flex;
  }

  .buttons button {
    display: grid;
    place-items: center;
    inline-size: 2.75rem;
    block-size: 2.75rem;
    padding: 0;
    border-radius: 50%;
    background: transparent;
  }

  .buttons button:active:not(:disabled),
  .summary:active {
    background: var(--key-down);
  }

  .buttons .main {
    background: var(--accent);
    color: var(--accent-ink);
  }

  .details {
    gap: 0.5rem;
    padding: 0.25rem;
  }

  .time {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 0.375rem;
    min-inline-size: 0;
  }

  input {
    flex: 1;
    min-inline-size: 0;
    block-size: 2.75rem;
    accent-color: var(--accent);
  }

  .feedback {
    gap: 0.5rem;
  }

  .feedback .key,
  .stop {
    min-block-size: 2.75rem;
  }

  .stop {
    margin-inline-start: auto;
    padding-inline: 0.5rem;
  }

  .spinner {
    flex: 0 0 1.5rem;
    aspect-ratio: 1;
    border: 3px solid var(--line);
    border-block-start-color: var(--accent);
    border-radius: 50%;
    animation: spin 0.9s linear infinite;
  }

  @keyframes spin {
    to {
      rotate: 360deg;
    }
  }
</style>
