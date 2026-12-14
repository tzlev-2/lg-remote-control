<script lang="ts">
  import { remote } from '$lib/remote.svelte';
  import { t } from '$lib/texts';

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
  let drag: { id: number; x: number; y: number; moved: number; at: number } | null = null;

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
    return () => figure.removeEventListener('wheel', wheel);
  });

  function down(event: PointerEvent) {
    if (!pointing || drag || !event.isPrimary) return;
    figure.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: 0, at: event.timeStamp };
  }

  function move(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    const scale = TV_WIDTH / figure.clientWidth;
    remote.move(dx * scale, dy * scale);
  }

  function up(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;
    const tap = drag.moved < TAP_SLOP && event.timeStamp - drag.at < TAP_MS;
    drag = null;
    if (tap) void remote.click();
  }

  function cancel(event: PointerEvent) {
    if (drag?.id === event.pointerId) drag = null;
  }
</script>

<div class="view">
  <figure
    bind:this={figure}
    class:pointing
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
    <button type="button" class="key" aria-pressed={!pointing} onclick={() => (pointing = false)}>{t.viewing}</button>
    <button type="button" class="key" aria-pressed={pointing} onclick={() => (pointing = true)}>{t.pointer}</button>
    {#if pointing}
      <p>{t.pointerHint}</p>
    {/if}
  </div>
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
    cursor: crosshair;
    user-select: none;
    outline: 2px solid var(--accent);
  }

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
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .bar .key {
    min-block-size: 2.5rem;
    background: var(--surface);
    font-size: 0.9rem;
  }

  .bar .key[aria-pressed='true'] {
    background: var(--accent);
    color: var(--accent-ink);
  }

  .bar p {
    margin: 0;
    font-size: 0.85rem;
    opacity: 0.8;
  }
</style>
