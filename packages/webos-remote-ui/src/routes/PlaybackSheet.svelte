<script lang="ts">
  import { onDestroy } from 'svelte';
  import { music } from '$lib/music.svelte';
  import { remote } from '$lib/remote.svelte';
  import { t } from '$lib/texts';
  import Sheet from './Sheet.svelte';
  import Icon from './Icon.svelte';

  let { name }: { name: string } = $props();
  const prompt = $derived(music.prompt);
  const count = $derived(music.player.entries.length);
  const clearing = $derived(prompt?.kind === 'clear');
  const replacing = $derived(prompt?.kind === 'play' && count > 0);
  const manual = $derived(!clearing && music.offline && !remote.canWake);
  const title = $derived(clearing ? (music.active ? t.stopClearTitle : t.clearTitle)
    : manual ? t.status.off : replacing ? t.replaceTitle : music.offline ? t.wakeTitle : t.queueStart);

  function close() { music.prompt = null; }
  onDestroy(close);
</script>

<Sheet {title} onclose={close} dismissButton>
  <div class="summary"><Icon name="screen" size={18} /><bdi>{name}</bdi>{#if count} · {t.trackCount(count)}{/if}</div>
  {#if clearing}
    <p>{t.clearHelp}</p>
  {:else}
    {#if manual}<p>{t.manualWake}</p>
    {:else}
      {#if music.offline}<p>{t.wakeNotice}</p>{/if}
      {#if replacing && prompt?.kind === 'play'}<p>{t.replaceHint(prompt.count)}</p>{/if}
    {/if}
    {#if prompt?.kind === 'play'}
      {@const selection = prompt.target}
      <button type="button" class="key" disabled={music.running} onclick={() => music.enqueue(selection)}>
        <Icon name="plus" />{t.appendInstead}
      </button>
    {/if}
  {/if}
  <div class="actions">
    <button type="button" class="key" onclick={close}>{t.cancel}</button>
    {#if !manual}
      <button type="button" class="key" class:danger={clearing} class:primary={!clearing}
        disabled={music.running || (clearing && !count)} onclick={() => music.confirm()}>
        {clearing ? (music.active ? t.stopClear : t.queueClear)
          : music.offline ? (replacing ? t.wakeReplace : t.wakePlay) : replacing ? t.replacePlay : t.queueStart}
      </button>
    {/if}
  </div>
</Sheet>

<style>
  p { color: var(--soft); margin: 0; }
  .summary { display: flex; align-items: center; gap: .5rem; border-radius: .85rem; padding: .75rem; background: var(--key); }
  bdi { font-weight: 650; overflow-wrap: anywhere; }
  .actions { display: flex; gap: .5rem; }
  .actions button { flex: 1; }
  .actions button:last-child { flex: 1.65; }
</style>
