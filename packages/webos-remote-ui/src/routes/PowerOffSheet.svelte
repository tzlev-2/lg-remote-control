<script lang="ts">
  import { remote } from '$lib/remote.svelte';
  import { t } from '$lib/texts';
  import Sheet from './Sheet.svelte';

  let { name, onclose }: { name?: string; onclose: () => void } = $props();

  function confirm() {
    void remote.turnOff();
    onclose();
  }
</script>

<Sheet title={name ? t.turnOffNamed(name) : t.turnOffAsk} {onclose}>
  <div class="actions">
    <button type="button" class="key" onclick={onclose}>{t.cancel}</button>
    <button type="button" class="key danger" onclick={confirm}>{t.turnOff}</button>
  </div>
</Sheet>

<style>
  .actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.5rem;
  }
</style>
