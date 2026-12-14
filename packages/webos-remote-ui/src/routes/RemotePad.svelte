<script lang="ts">
  import { remote } from '$lib/remote.svelte';
  import { t } from '$lib/texts';
  import HoldKey from './HoldKey.svelte';
  import Icon from './Icon.svelte';

  let { onpower, compact = false }: { onpower: (trigger: HTMLElement) => void; compact?: boolean } = $props();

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
    if (event.ctrlKey || event.altKey || event.metaKey || target.closest('input, dialog')) return;
    if (event.key === 'Enter' && target.closest('button')) return;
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
    <HoldKey class="key mute" label={remote.muted ? t.unmute : t.mute} onpress={() => remote.toggleMute()}><Icon name={remote.muted ? 'muted' : 'sound'} /></HoldKey>
    <output dir="rtl">
      <span>{t.volume}</span>
      <strong>{remote.muted ? '—' : (remote.volume ?? '—')}</strong>
    </output>
    <HoldKey class="key" repeat label={t.volumeUp} onpress={() => remote.changeVolume('up')}>
      <Icon name="plus" size={28} />
    </HoldKey>
  </div>

  {#if !compact}<div class="row four">
    <HoldKey class="key" label={t.rewind} onpress={() => remote.media('rewind')}><Icon name="rewind" /></HoldKey>
    <HoldKey class="key" label={t.pause} onpress={() => remote.media('pause')}><Icon name="pause" /></HoldKey>
    <HoldKey class="key" label={t.play} onpress={() => remote.media('play')}><Icon name="play" /></HoldKey>
    <HoldKey class="key" label={t.forward} onpress={() => remote.media('fastForward')}><Icon name="forward" /></HoldKey>
  </div>{/if}
</section>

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

  .power { color: var(--danger); }

  .compact .dpad { --size: 9.375rem; }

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
    flex-direction: column;
    gap: 0.1rem;
    min-block-size: 2.75rem;
    padding-inline: 0.25rem;
    font-size: 0.85rem;
    line-height: 1.2;
  }

  .dpad {
    --size: min(var(--dpad, 12.25rem), 60vw, 29dvh, max(9rem, 100dvh - var(--footer-height) - var(--remote-banner-space, 0px) - 23rem));
    position: relative;
    inline-size: max(var(--size), 9rem);
    aspect-ratio: 1;
    margin-inline: auto;
    border-radius: 50%;
    background: var(--key);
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
    box-shadow: 0 0 0 0.4rem var(--surface);
  }

  .dpad :global(.ok:active) {
    filter: brightness(0.88);
  }

  .volume {
    display: grid;
    grid-template-columns: 1fr 1fr 4rem 1fr;
    align-items: center;
    border-radius: 1rem;
    background: var(--key);
  }

  .volume :global(.key) {
    touch-action: none;
  }

  output {
    display: grid;
    justify-items: center;
    line-height: 1.15;
  }

  output span {
    font-size: 0.8rem;
    color: var(--soft);
  }

  output strong {
    font-size: 1.25rem;
    font-variant-numeric: tabular-nums;
  }
</style>
