<script lang="ts">
  import { tick } from 'svelte';
  import { remote } from '$lib/remote.svelte';
  import type { Tv } from '$lib/tv-list';
  import { t } from '$lib/texts';
  import Icon from './Icon.svelte';
  import Sheet from './Sheet.svelte';

  let { target, selected, connection, showList, onpick, onsettings, ondisconnect, onpower }: {
    target?: Tv;
    selected?: Tv;
    connection: number | null;
    showList: boolean;
    onpick: (tv: Tv) => void;
    onsettings: () => void;
    ondisconnect: () => void;
    onpower: (trigger?: HTMLButtonElement) => void;
  } = $props();

  let trigger = $state<HTMLButtonElement>();
  let pickerOpen = $state(false);

  const phase = $derived(selected ? remote.phase : 'idle');
  const pending = $derived(phase === 'checking' || phase === 'connecting' || phase === 'waking' || phase === 'prompt');
  const status = $derived(
    target?.dlnaOnly ? t.playerOnly
      : connection !== null ? t.status.connected
      : !selected || pending ? t.connecting
      : t.disconnected
  );
  const tvs = $derived(target && !remote.tvs.some((tv) => tv.id === target.id) ? [...remote.tvs, target] : remote.tvs);

  async function restoreFocus() {
    await tick();
    trigger?.focus();
  }

  function closePicker() {
    pickerOpen = false;
    void restoreFocus();
  }

  function choose(tv: Tv) {
    closePicker();
    onpick(tv);
  }

  function openPowerOff() {
    pickerOpen = false;
    onpower(trigger);
  }
</script>

{#snippet powerDot(tv: Tv, legacyConnected = false, legacyPending = false)}
  {#if tv.power}
    <span class="dot" class:connected={tv.power.state === 'on' || tv.power.state === 'screenOff'}
      class:pending={tv.power.state === 'standby'} role="img" aria-label={t.powerState[tv.power.state]}></span>
  {:else}
    <span class="dot" class:connected={legacyConnected} class:pending={legacyPending} aria-hidden="true"></span>
  {/if}
{/snippet}

{#snippet devices(title: string, current?: string)}
  <nav class="devices" class:scrollable={!showList} aria-label={title}>
    {#each tvs as tv (tv.id)}
      <button type="button" class="key device" aria-pressed={current === tv.id} onclick={() => choose(tv)}>
        {@render powerDot(tv)}
        <Icon name={tv.dlnaOnly ? 'music' : 'screen'} size={20} />
        <bdi>{tv.name}</bdi>
        <span class="device-details">
          {#if tv.power && !tv.power.paired}<span class="device-status">{t.unpaired}</span>{/if}
          {#if current === tv.id}
            <span class="device-status">{status}</span>
          {:else if tv.dlnaOnly}
            <span class="device-status">{t.playerOnly}</span>
          {/if}
        </span>
        {#if current === tv.id}
          <Icon name="check" size={18} />
        {/if}
      </button>
    {/each}
  </nav>
{/snippet}

<div class="top">
  {#if !showList}
    <button type="button" class="trigger" bind:this={trigger} aria-haspopup="dialog" aria-expanded={pickerOpen} onclick={() => (pickerOpen = true)}>
      {#if target}
        {@render powerDot(target, connection !== null, pending)}
        <bdi>{target.name}</bdi>
        <span class="status" aria-live="polite">{status}</span>
      {:else}
        <span class="label">{t.displays}</span>
      {/if}
      <Icon name="down" size={18} />
    </button>
  {:else if tvs.length && !remote.listFailed}
    <h2>{t.pickTvFirst}</h2>
  {/if}
  <button type="button" class="settings" aria-label={t.settings} title={t.settings} onclick={onsettings}><Icon name="gear" /></button>
</div>

{#if showList}
  {@render devices(t.pickTv)}
{:else if pickerOpen}
  <Sheet title={t.displays} onclose={closePicker} dismissButton>
    {#if tvs.length}
      {@render devices(t.pickTv, target?.id)}
    {:else}
      <p>{remote.listFailed ? t.listFailed : remote.listReady ? t.myTvsNone : t.listLoading}</p>
    {/if}
    {#if selected}
      <div class="actions">
        <button type="button" class="key" onclick={() => { closePicker(); ondisconnect(); }}>{t.disconnect}</button>
        {#if connection !== null}
          <button type="button" class="key power" onclick={openPowerOff}><Icon name="power" size={20} />{t.turnOffDisplay}</button>
        {/if}
      </div>
    {/if}
  </Sheet>
{/if}

<style>
  .top {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  h2 {
    flex: 1;
    margin: 0;
    font-size: 1.2rem;
  }

  .trigger,
  .settings {
    display: flex;
    align-items: center;
    justify-content: center;
    min-block-size: 2.75rem;
    border-radius: 0.85rem;
    background: var(--surface);
  }

  .trigger {
    flex: 1;
    min-inline-size: 0;
    gap: 0.5rem;
    padding-inline: 0.75rem;
    text-align: start;
  }

  .trigger bdi,
  .label {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: match-parent;
    font-weight: 650;
  }

  .status,
  .device-status {
    color: var(--soft);
    font-size: 0.85rem;
    white-space: nowrap;
  }

  .dot {
    flex: none;
    inline-size: 0.55rem;
    block-size: 0.55rem;
    border-radius: 50%;
    background: var(--soft);
  }

  .dot.connected {
    background: var(--accent);
  }

  .dot.pending {
    background: transparent;
    border: 2px solid var(--accent);
  }

  .settings {
    flex: 0 0 2.75rem;
    margin-inline-start: auto;
    padding: 0;
  }

  .devices {
    display: grid;
    gap: 0.35rem;
  }

  .scrollable {
    max-block-size: 50dvh;
    overflow-y: auto;
  }

  .device:focus-visible {
    outline-offset: -3px;
  }

  .device {
    display: grid;
    grid-template-columns: auto auto minmax(0, 1fr) auto auto;
    justify-content: stretch;
    text-align: start;
  }

  .device-details {
    display: grid;
  }

  .device bdi {
    justify-self: start;
    overflow-wrap: anywhere;
  }

  .device[aria-pressed='true'] {
    color: var(--accent);
    font-weight: 650;
  }

  .top + .devices .device {
    background: var(--surface);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    border-block-start: 1px solid var(--line);
    padding-block-start: 0.75rem;
  }

  .actions button {
    flex: 1 0 auto;
    min-block-size: 2.75rem;
  }

  .power {
    color: var(--danger);
  }

  p {
    margin: 0;
  }
</style>
