<script>
  import { getContext } from 'svelte';
  import ContextLayer from './ContextLayer.svelte';

  let { depth, onRender } = $props();
  onRender();
  const getVal = getContext('bench-depth');
</script>

<div class="ctx-layer">
  {#if depth <= 1}
    <span class="ctx-leaf-value">Leaf Context Value: {getVal()}</span>
  {:else}
    <ContextLayer depth={depth - 1} {onRender} />
  {/if}
</div>
