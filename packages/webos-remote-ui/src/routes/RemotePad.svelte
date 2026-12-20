<script lang="ts">
  import { remote } from '$lib/remote.svelte';
  import { t } from '$lib/texts';
  import { music } from '$lib/music.svelte';
  import Sheet from './Sheet.svelte';
  import HoldKey from './HoldKey.svelte';
  import Icon from './Icon.svelte';

  let { onpower, compact = false }: { onpower: (trigger: HTMLElement) => void; compact?: boolean } = $props();

  let video = $state(false);
  const arrows = [
    { name: 'up', button: 'UP' },
    { name: 'left', button: 'LEFT' },
    { name: 'right', button: 'RIGHT' },
    { name: 'down', button: 'DOWN' }
  ] as const;

  const keys: Record<string, string> = {
    ArrowUp: 'UP',
    ArrowDown: 'DOWN',
    ArrowLeft: 'LEFT',
    ArrowRight: 'RIGHT',
    Enter: 'ENTER',
    Backspace: 'BACK'
  };

  function onkeydown(event: KeyboardEvent) {
    if (compact) return;
    const target = event.target as HTMLElement;
    if (event.ctrlKey || event.altKey || event.metaKey || target.closest('input, textarea, select, dialog, [contenteditable=true]')) return;
    if (event.key === 'Enter' && target.closest('button, a')) return;
    const button = keys[event.key];
    if (!button) return;
    event.preventDefault();
    void remote.press(button);
  }
</script>

<svelte:window {onkeydown} />

<section class="pad" class:compact dir="ltr">
  <div class="row three" dir="rtl">
    <button type="button" class="key stack power" aria-label={t.turnOffDisplay} onclick={(event) => onpower(event.currentTarget)}>
      <Icon name="power" /><span>{t.turnOff}</span>
    </button>
    <HoldKey class="key stack" label={t.home} onpress={() => remote.press('HOME')}>
      <Icon name="home" /><span>{t.home}</span>
    </HoldKey>
    <HoldKey class="key stack" label={t.back} onpress={() => remote.press('BACK')}>
      <Icon name="back" /><span>{t.back}</span>
    </HoldKey>
  </div>

  <div class="dpad">
    {#each arrows as arrow (arrow.name)}
      <HoldKey class="arrow {arrow.name}" repeat label={t[arrow.name]} onpress={() => remote.press(arrow.button)}>
        <Icon name={arrow.name} size={34} />
      </HoldKey>
    {/each}
    <HoldKey class="ok" label={t.ok} onpress={() => remote.press('ENTER')}>OK</HoldKey>
  </div>

  <div class="volume">
    <HoldKey class="key" repeat label={t.volumeDown} onpress={() => remote.changeVolume('down')}>
      <Icon name="minus" size={28} />
    </HoldKey>
    <HoldKey class="key mute" label={remote.muted ? t.unmute : t.mute} onpress={() => remote.toggleMute()}>
      <Icon name={remote.muted ? 'muted' : 'sound'} />
    </HoldKey>
    <output dir="ltr" aria-label={t.volume}>
      <span aria-hidden="true"><i style:width={`${remote.muted ? 0 : remote.volume ?? 0}%`}></i></span>
      <strong>{remote.muted ? '—' : (remote.volume ?? '—')}</strong>
    </output>
    <HoldKey class="key" repeat label={t.volumeUp} onpress={() => remote.changeVolume('up')}>
      <Icon name="plus" size={28} />
    </HoldKey>
  </div>

  {#if !compact}
    {#if music.visible}
      <button type="button" class="video" aria-haspopup="dialog" onclick={() => (video = true)} dir="rtl">
        <Icon name="film" size={20}/>{t.videoControls}<Icon name="left" size={16}/>
      </button>
    {:else}
      {@render transport()}
    {/if}
  {/if}
</section>

{#snippet transport()}
  <div class="row four" dir="ltr" role="group" aria-label={t.videoControls}>
    <HoldKey class="key" label={t.rewind} onpress={() => remote.media('rewind')}><Icon name="rewind" /></HoldKey>
    <HoldKey class="key" label={t.pause} onpress={() => remote.media('pause')}><Icon name="pause" /></HoldKey>
    <HoldKey class="key" label={t.play} onpress={() => remote.media('play')}><Icon name="play" /></HoldKey>
    <HoldKey class="key" label={t.forward} onpress={() => remote.media('fastForward')}><Icon name="forward" /></HoldKey>
  </div>
{/snippet}

{#if video && !compact}
  <Sheet title={t.videoControls} dismissButton onclose={() => (video = false)}>
    <p>{t.videoHelp}</p>
    {@render transport()}
  </Sheet>
{/if}

<style>
  .pad {
    display: grid;
    gap: 0.4rem;
    inline-size: 100%;
    max-inline-size: 25rem;
    margin-inline: auto;
    padding: 0.6rem;
    border-radius: 1.75rem;
    background: var(--surface);
  }

  .power { color: var(--danger); background: color-mix(in srgb, var(--danger) 11%, var(--surface)); }
  .video {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: .55rem;
    color: var(--soft);
    font-size: .9rem;
    font-weight: 600;
    background: transparent;
    min-block-size: 2.75rem;
    border-radius: 1rem;
  }
  .video:active { background: var(--key); }
  p { color: var(--soft); margin: 0; }
  .four :global(.key) { min-block-size: 2.75rem; }


  .row {
    display: grid;
    gap: 0.6rem;
  }

  .three {
    grid-template-columns: repeat(3, 1fr);
  }

  .four {
    grid-template-columns: repeat(4, 1fr);
  }

  .pad :global(.stack) {
    gap: .45rem;
    font-weight: 650;
    min-block-size: 2.75rem;
    padding-inline: 0.25rem;
    font-size: 0.85rem;
    line-height: 1.2;
  }

  .dpad {
    --size: min(15.5rem, 60vw, 29dvh, 100dvh - max(7.25rem, var(--footer-height)) - var(--remote-banner-space, 0px) - 21.75rem);
    box-shadow: inset 0 0 0 1px var(--line), inset 0 3px 8px #0f393812;
    position: relative;
    inline-size: max(var(--size), 9rem);
    aspect-ratio: 1;
    margin-inline: auto;
    border-radius: 50%;
    background: color-mix(in srgb, var(--key) 62%, var(--key-down));
    overflow: hidden;
  }

  /* ארבעה משולשים שמכסים את כל העיגול, כך שאין שטח מת בין החצים. */
  .dpad :global(.arrow) {
    position: absolute;
    inset: 0;
    display: flex;
    padding: 4%;
    background: transparent;
    touch-action: none;
  }

  .dpad :global(.arrow:active) {
    background: var(--key-down);
  }

  .dpad :global(.arrow:focus-visible) {
    outline: none;
    background: var(--key-down);
  }

  .dpad :global(.up) {
    clip-path: polygon(0 0, 100% 0, 50% 50%);
    align-items: flex-start;
    justify-content: center;
  }

  .dpad :global(.down) {
    clip-path: polygon(0 100%, 100% 100%, 50% 50%);
    align-items: flex-end;
    justify-content: center;
  }

  .dpad :global(.left) {
    clip-path: polygon(0 0, 0 100%, 50% 50%);
    align-items: center;
    justify-content: flex-start;
  }

  .dpad :global(.right) {
    clip-path: polygon(100% 0, 100% 100%, 50% 50%);
    align-items: center;
    justify-content: flex-end;
  }

  .dpad :global(.ok) {
    position: absolute;
    inset: 29%;
    border-radius: 50%;
    background: var(--accent);
    color: var(--accent-ink);
    font-size: 1.35rem;
    font-weight: 600;
    box-shadow: 0 0 0 0.4rem var(--surface), 0 7px 17px #062f3626;
  }

  .dpad :global(.ok:active) {
    filter: brightness(0.88);
  }

  .volume {
    display: grid;
    grid-template-columns: 1fr 3rem 6rem 1fr;
    align-items: center;
    border-radius: 1rem;
    background: var(--key);
  }

  .volume :global(.key) {
    touch-action: none;
    min-block-size: 2.85rem;
    padding-inline: 0;
  }

  output { display: flex; align-items: center; gap: .65rem; }
  output span { flex: 1; background: var(--line); height: .3rem; border-radius: 1rem; }
  output i { display: block; height: 100%; background: var(--accent); border-radius: 1rem; }
  output strong { font-variant-numeric: tabular-nums; min-inline-size: 1.65rem; }

  .pad.compact {
    grid-template-columns: 1fr minmax(9rem, 46%);
    align-content: center;
    align-items: center;
    padding: .5rem;
    gap: .65rem;
  }
  .compact .dpad { grid-area: 1 / 2 / 3; inline-size: 100%; }
  .compact .row { gap: .2rem; align-self: end; }
  .compact :global(.stack) { padding: 0; border-radius: .75rem; }
  .compact span { display: none; }
  .compact .volume { align-self: start; grid-template-columns: repeat(3, 1fr); position: relative; }
  .compact .volume :global(.mute) { padding-block-end: 1.05rem; }
  .compact .volume :global(.mute svg) { width: 1rem; }
  .compact output { position: absolute; inset: auto 0 .1rem; text-align: center; justify-content: center; font-size: .78rem; pointer-events: none; }
  @media (max-height: 42rem) {
    .pad { padding: .45rem; gap: .32rem; }
    .pad.compact { grid-template-columns: 1fr 9rem; padding: .4rem; gap: .4rem; }
  }
  @media (max-width: 22rem) {
    .pad.compact { padding: .35rem; gap: .25rem; }
    .compact .row { gap: .1rem; }
    .compact .dpad { inline-size: 8.5rem; }
  }
</style>
