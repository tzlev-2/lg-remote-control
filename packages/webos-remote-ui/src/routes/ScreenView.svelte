<script lang="ts">
  import { remote } from '$lib/remote.svelte';
  import { t } from '$lib/texts';

  import Icon from './Icon.svelte';

  const PAUSE = 700;
  /** בשליטה בסמן: כ־4–5 תמונות בשנייה, כדי לראות את תוצאת ההזזה. */
  const POINTER_PAUSE = 200;
  const FAILED_PAUSE = 3000;
  /** רוחב ממשק המסך ביחידות של הסמן, בהערכה: גרירה לרוחב התמונה מזיזה את הסמן לרוחב המסך בערך. */
  const TV_WIDTH = 1280;
  /** הקשה קצרה שזזה פחות מזה נחשבת ללחיצה. */
  const TAP_SLOP = 8;
  const TAP_MS = 350;
  /** חריץ אחד בגלגלת (100 פיקסלים) הוא 20 יחידות גלילה. */
  const WHEEL_SCALE = 0.2;

  let url = $state('');
  let failed = $state(false);
  let pointing = $state(false);
  let figure: HTMLElement;
  let drag: { id: number; x: number; y: number; moved: boolean; at: number } | null = null;

  function load(src: string) {
    return new Promise<void>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('image'));
      image.src = src;
    });
  }

  // תמונה אחרי תמונה, ולא לפי שעון: ברשת איטית הבקשות לא נערמות.
  $effect(() => {
    let alive = true;
    void (async () => {
      while (alive) {
        if (document.visibilityState === 'visible') {
          try {
            const next = await remote.screenshot();
            await load(next);
            if (!alive) return;
            url = next;
            failed = false;
          } catch {
            failed = true;
          }
        }
        await new Promise((resolve) => setTimeout(resolve, failed ? FAILED_PAUSE : pointing ? POINTER_PAUSE : PAUSE));
      }
    })();
    return () => {
      alive = false;
    };
  });

  // הדפדפן מאזין לגלגלת באופן פסיבי כברירת מחדל, ואז אי אפשר למנוע את גלילת הדף.
  $effect(() => {
    if (!pointing) {
      drag = null;
      return;
    }
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 20 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? 400 : 1;
      remote.scroll(event.deltaX * unit * WHEEL_SCALE, event.deltaY * unit * WHEEL_SCALE);
    };
    figure.addEventListener('wheel', wheel, { passive: false });
    return () => {
      figure.removeEventListener('wheel', wheel);
      remote.clearPointer();
    };
  });

  function down(event: PointerEvent) {
    if (!pointing || drag || !event.isPrimary || event.button !== 0) return;
    figure.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, at: event.timeStamp };
  }

  function move(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < TAP_SLOP) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.moved = true;
    const scale = TV_WIDTH / figure.clientWidth;
    remote.move(dx * scale, dy * scale);
  }

  function up(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;
    move(event);
    const tap = !drag.moved && event.timeStamp - drag.at < TAP_MS;
    drag = null;
    if (tap) remote.click();
  }

  function cancel(event: PointerEvent) {
    if (drag?.id === event.pointerId) drag = null;
  }
</script>

<div class="view">
  <figure
    bind:this={figure}
    class:pointing
    aria-describedby="pointer-help"
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={cancel}
    onlostpointercapture={cancel}
  >
    {#if url}
      <img src={url} alt={t.screenAlt} class:stale={failed} draggable="false" />
    {/if}
    {#if failed || !url}
      <figcaption>{failed ? t.screenFailed : t.screenLoading}</figcaption>
    {/if}
  </figure>
  <div class="bar">
    <button type="button" class="key" aria-pressed={!pointing} onclick={() => (pointing = false)}><Icon name="screen" size={18}/>{t.viewing}</button>
    <button type="button" class="key" aria-pressed={pointing} onclick={() => (pointing = true)}><Icon name="pointer" size={18}/>{t.pointer}</button>
  </div>
  <p id="pointer-help" aria-live="polite">{pointing ? t.controlHint : t.viewHint}</p>
</div>

<style>
  .view {
    display: grid;
    gap: 0.5rem;
  }

  figure {
    position: relative;
    display: grid;
    place-items: center;
    inline-size: 100%;
    aspect-ratio: 16 / 9;
    margin: 0;
    border-radius: 1rem;
    background: #05090a;
    overflow: hidden;
  }

  .pointing {
    touch-action: none;
    cursor: grab;
    user-select: none;
    outline: 2px solid var(--accent);
  }

  .pointing:active { cursor: grabbing; }

  img {
    inline-size: 100%;
    block-size: 100%;
    object-fit: contain;
    pointer-events: none;
  }

  .stale {
    opacity: 0.4;
  }

  figcaption {
    position: absolute;
    color: #e6f1f2;
  }

  .bar {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    background: var(--surface);
    border-radius: 1rem;
    padding: .18rem;
  }

  .bar .key {
    min-block-size: 2.75rem;
    border-radius: .85rem;
    background: var(--surface);
    font-size: 0.9rem;
  }

  .bar .key[aria-pressed='true'] {
    font-weight: 650;
    background: var(--accent);
    color: var(--accent-ink);
  }

  p {
    text-align: center;
    color: var(--soft);
    margin: 0;
    font-size: 0.85rem;
    line-height: 1.28;
  }
  @media (max-width: 59.99rem) {
    .view { --controls: 21.75rem; gap: .35rem; }
    figure { max-inline-size: max(15rem, (100dvh - var(--controls) - var(--footer-height) - var(--remote-banner-space, 0px) - env(safe-area-inset-top)) * 16 / 9); justify-self: center; }
  }

  @media (min-width: 39rem) and (max-width: 59.99rem) and (orientation: landscape) {
    .view { --controls: 10.25rem; }
  }
</style>
