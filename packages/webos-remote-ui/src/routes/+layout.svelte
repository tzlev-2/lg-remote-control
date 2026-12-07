<script lang="ts">
  import '../app.css';
  import '$lib/install.svelte';

  let { children } = $props();
</script>

{@render children()}
