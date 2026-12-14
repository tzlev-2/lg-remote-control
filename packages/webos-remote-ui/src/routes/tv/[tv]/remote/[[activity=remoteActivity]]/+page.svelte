<script lang="ts">
  import RemoteView from '../../../../RemoteView.svelte';
  import type { PageProps } from './$types';

  let { params }: PageProps = $props();
</script>

<RemoteView tvId={params.tv} activity={params.activity} />
