<script lang="ts">
  import Settings from '../../Settings.svelte';
  import type { PageProps } from './$types';

  let { params }: PageProps = $props();
</script>

<Settings editId={params.tv} />
