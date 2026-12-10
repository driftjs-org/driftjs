<script>
  import { setContext } from 'svelte';
  import ThemeConsumer from './ThemeConsumer.svelte';

  let { ids, getTheme } = $props();
  setContext('bench-theme', getTheme);
</script>

<div class="override-branch">
  {#each ids as id (id)}
    <ThemeConsumer {id} />
  {/each}
</div>
