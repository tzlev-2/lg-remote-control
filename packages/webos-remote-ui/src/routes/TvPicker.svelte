<script lang="ts">
  import { tick } from 'svelte';
  import { remote } from '$lib/remote.svelte';
  import type { Tv } from '$lib/tv-list';
  import { t } from '$lib/texts';
  import Icon from './Icon.svelte';
  import InstallButton from './InstallButton.svelte';
  import ManualTv from './ManualTv.svelte';
  import Sheet from './Sheet.svelte';

  let { target, selected, connection, showList, onback, onpick, onsettings, ondisconnect, onpower }: {
    target?: Tv;
    selected?: Tv;
    connection: number | null;
    showList: boolean;
    onback?: () => void;
    onpick: (tv: Tv) => void;
    onsettings: () => void;
    ondisconnect: () => void;
    onpower: (trigger?: HTMLButtonElement) => void;
  } = $props();

  const pickerId = $props.id();
  let trigger = $state<HTMLButtonElement>();
  let adding = $state(false);
  let searching = $state(false);

  async function refresh() {
    searching = true;
    await remote.loadList();
    searching = false;
  }

  let pickerOpen = $state(false);

  const phase = $derived(selected ? remote.phase : 'idle');
  const pending = $derived(phase === 'checking' || phase === 'connecting' || phase === 'waking' || phase === 'prompt');
  const status = $derived(
    target?.dlnaOnly ? t.playerOnly
      : connection !== null ? t.status.connected
      : !selected || pending ? t.connecting
      : phase === 'off' ? t.powerState.off : t.disconnected
  );
  const tvs = $derived(target && !remote.tvs.some((tv) => tv.id === target.id) ? [...remote.tvs, target] : remote.tvs);

  function openPicker(event: MouseEvent & { currentTarget: HTMLButtonElement }) {
    trigger = event.currentTarget;
    pickerOpen = true;
  }

  async function restoreFocus() {
    await tick();
    trigger?.focus();
  }

  function closePicker() {
    adding = false;
    pickerOpen = false;
    void restoreFocus();
  }

  function choose(tv: Tv) {
    closePicker();
    onpick(tv);
  }

  function openPowerOff() {
    adding = false;
    pickerOpen = false;
    onpower(trigger);
  }
</script>

{#snippet powerDot(tv: Tv, legacyConnected = false, legacyPending = false)}
  {#if tv.power}
    <span class="dot" class:connected={tv.power.state === 'on' || tv.power.state === 'screenOff'}
      class:pending={tv.power.state === 'standby'} aria-hidden="true"></span>
  {:else}
    <span class="dot" class:connected={legacyConnected} class:pending={legacyPending} aria-hidden="true"></span>
  {/if}
{/snippet}

{#snippet devices(title: string, current?: string)}
  <nav class="devices" class:scrollable={!showList} aria-label={title}>
    {#each tvs as tv, index (tv.id)}
      {@const statusId = `${pickerId}-power-${index}`}
      <button type="button" class="device" aria-label={tv.name} aria-describedby={statusId} aria-pressed={current === tv.id} onclick={() => choose(tv)}>
        <span class="symbol"><Icon name={tv.dlnaOnly ? 'music' : 'screen'} size={20} /></span>
        <span class="device-details">
          <bdi>{tv.name}</bdi>
          <small id={statusId}>
            {@render powerDot(tv, current === tv.id && connection !== null)}
            {current === tv.id ? status : tv.dlnaOnly ? t.playerOnly : t.powerState[tv.power?.state ?? 'unknown']}
            {#if tv.power && !tv.power.paired} · <span>{t.unpaired}</span>{/if}
          </small>
        </span>
        <Icon name={current === tv.id ? 'check' : 'left'} size={18} />
      </button>
    {/each}
  </nav>
{/snippet}

{#snippet discovery()}
  {#if remote.found.length}
    <strong>{t.found}</strong>
    <div class="devices">
      {#each remote.found as tv (tv.id)}
        <button type="button" class="device" onclick={() => choose(tv)}>
          <span class="symbol"><Icon name="screen" size={20}/></span>
          <span class="device-details"><bdi>{tv.name}</bdi><small><bdi dir="ltr">{tv.ip}</bdi></small></span>
          <strong>{t.connect}</strong><Icon name="left" size={18}/>
        </button>
      {/each}
    </div>
  {:else if remote.listReady}
    <p>{t.foundNone}</p>
  {/if}
  {#if remote.listFailed}<p role="alert">{t.listFailed}</p>{/if}
  <button type="button" class="key" onclick={refresh} disabled={searching}>
    <Icon name="refresh" size={19}/>{searching ? t.refreshing : t.refreshList}
  </button>
  <ManualTv {choose} />
{/snippet}

<div class="top">
  {#if showList}
    <span class="symbol"><Icon name="remote" /></span><strong>{t.title}</strong>
  {:else}
    <button type="button" class="trigger" aria-haspopup="dialog" aria-expanded={pickerOpen} onclick={openPicker}>
      <span class="symbol"><Icon name={target?.dlnaOnly ? 'music' : 'screen'} /></span>
      {#if target}
        <span class="selected">
          <bdi>{target.name}</bdi>
          <small class:live={connection !== null} aria-live="polite">
            {@render powerDot(target, connection !== null, pending)}<span>{status}</span>
          </small>
        </span>
      {:else}
        <strong>{t.displays}</strong>
      {/if}
      <Icon name="down" size={18} />
    </button>
  {/if}
  {#if onback}
    <button type="button" class="key back" onclick={onback}><Icon name="right" size={18}/>{t.backToRemote}</button>
  {:else}
    <button type="button" class="settings" aria-label={t.settings} title={t.settings} onclick={onsettings}><Icon name="gear" /></button>
  {/if}
</div>

{#if showList}
  {#if tvs.length}
    <h2>{t.pickTvFirst}</h2>
    {@render devices(t.pickTv)}
    {#if remote.found.length || adding}
      {@render discovery()}
    {:else}
      <button type="button" class="key add" onclick={() => (adding = true)}><Icon name="plus"/>{t.addDisplay}</button>
    {/if}
  {:else if !remote.listReady && !remote.listFailed}
    <p>{t.listLoading}</p>
  {:else}
    <div class="intro">
      <span class="symbol"><Icon name="wifi" size={34}/></span>
      <h2>{t.connectTitle}</h2>
      <p>{t.foundHint}</p>
    </div>
    {@render discovery()}
  {/if}
  <InstallButton />
{:else if pickerOpen}
  <Sheet title={adding ? t.addDisplay : t.displays} onclose={closePicker} dismissButton>
    {#if adding}
      {@render discovery()}
    {:else}
      {#if tvs.length}
        {@render devices(t.pickTv, target?.id)}
      {:else}
        <p>{remote.listFailed ? t.listFailed : remote.listReady ? t.myTvsNone : t.listLoading}</p>
      {/if}
      <button type="button" class="key add" onclick={() => (adding = true)}><Icon name="plus"/>{t.addDisplay}</button>
      {#if selected}
        <div class="actions">
          <button type="button" class="key" onclick={() => { closePicker(); ondisconnect(); }}>{t.disconnect}</button>
          {#if connection !== null}
            <button type="button" class="key power" onclick={openPowerOff}><Icon name="power" size={20} />{t.turnOffDisplay}</button>
          {/if}
        </div>
      {/if}
    {/if}
  </Sheet>
{/if}

<style>
  .top, .trigger, .device, .actions, small { display: flex; align-items: center; gap: .6rem; }
  h2 { margin: .65rem 0; font-size: 1.4rem; }
  .selected, .device-details { min-inline-size: 0; display: grid; text-align: start; }
  .selected { font-size: 1.14rem; }
  .selected bdi { text-overflow: ellipsis; white-space: nowrap; overflow: hidden; }
  bdi { justify-self: start; font-weight: 650; }
  .devices bdi { overflow-wrap: anywhere; }
  .devices small bdi { font-weight: 400; }
  .trigger { min-inline-size: 0; padding: 0; background: transparent; }
  .trigger :global(svg) { flex-shrink: 0; }
  .symbol, .settings { padding: 0; display: grid; place-items: center; background: var(--surface); border-radius: .95rem; flex: none; inline-size: 2.75rem; block-size: 2.75rem; }
  .intro { padding: clamp(1rem, 6dvh, 3.5rem) 0 1rem; text-align: center; }
  .intro .symbol { inline-size: 4.25rem; block-size: 4.25rem; margin: auto; border-radius: 1.5rem; background: var(--key-down); }
  .symbol, .live, .device strong, .add { color: var(--accent); }
  .settings, .back { margin-inline-start: auto; }
  .back { flex: none; min-block-size: 2.75rem; background: var(--surface); font-size: .9rem; }
  small { color: var(--soft); gap: .32rem; font-size: .84rem; }
  .dot { flex: none; inline-size: .45rem; block-size: .45rem; border-radius: 50%; background: var(--soft); }
  .dot.connected { background: var(--accent); }
  .dot.pending { background: transparent; border: 2px solid var(--accent); }
  .devices { display: grid; border-radius: 1.25rem; overflow: hidden; background: var(--surface); }
  .device { padding: .7rem .85rem; background: transparent; min-block-size: 4rem; }
  .device + .device { border-block-start: 1px solid var(--line); }
  .device .symbol { background: var(--key); }
  .device-details { flex: 1; }
  .device:focus-visible { outline-offset: -3px; }
  .device[aria-pressed=true], .add { background: var(--key-down); color: var(--accent); font-weight: 650; }
  .scrollable { max-block-size: 50dvh; overflow-y: auto; }
  .actions { justify-content: center; }
  .actions button { flex: 1; min-block-size: 2.75rem; padding: .25rem; background: transparent; }
  .power { color: var(--danger); }
  p { color: var(--soft); margin: 0; }
</style>
