<script>
  let { id } = $props();
  let c = $state(0);
  $effect(() => {
    void c;
    return () => {};
  });
</script>

<div class="churn-child" onclick={() => c++}>
  <span>Child #{id} ({c})</span>
</div>
