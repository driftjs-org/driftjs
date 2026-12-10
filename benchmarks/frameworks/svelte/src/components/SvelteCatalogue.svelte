<script>
  let { items = [] } = $props();
  let selected = $state('');
</script>

<div class="ssr-catalogue" data-selected={selected}>
  <main class="catalogue-grid">
    {#each items as p (p.id)}
      <div class="product-card" data-sku={p.sku} onclick={() => (selected = p.id)}>
        <h3>{p.name}</h3>
        <span class="price">${p.price}</span>
      </div>
    {/each}
  </main>
</div>
