<script lang="ts">
  import { install } from '$lib/install.svelte';
  import { t } from '$lib/texts';
  import Icon from './Icon.svelte';

  const hintId = $props.id();
  let help = $state(false);
  const native = $derived(install.state === 'button');

  async function activate() {
    if (native) help = !(await install.run());
    else help = !help;
  }
</script>

{#if install.state !== 'installed'}
  <button type="button" class="key primary" onclick={activate}
    aria-expanded={native ? undefined : help} aria-controls={help && !native ? hintId : undefined}>
    <Icon name="install" size={20} />{t.install}
  </button>
  {#if help && !native}
    <p id={hintId} role="status">{t.installHint[install.state]}</p>
  {/if}
{/if}

<style>
  p { margin: 0; color: var(--soft); line-height: 1.5; }
</style>
