<script>
  import { getContext } from 'svelte';
  let { id } = $props();
  const getTheme = getContext('bench-theme');
</script>

<span class="theme-consumer" data-id={id}>{getTheme()}</span>
