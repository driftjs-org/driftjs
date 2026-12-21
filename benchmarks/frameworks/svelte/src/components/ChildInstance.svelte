<script>
  let { id } = $props();
  let c = $state(id);
</script>

<div class="svelte-comp-instance" onclick={() => c++}>
  <span>Component #{id} (State: {c})</span>
</div>
