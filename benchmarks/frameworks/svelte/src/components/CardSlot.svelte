<script>
  let { title, badge, children } = $props();
</script>

<div class="slot-card">
  <header>
    <h4>{title}</h4>
    <span class="badge">{badge}</span>
  </header>
  <section class="slot-body">
    {@render children?.()}
  </section>
  <footer><button type="button">Action</button></footer>
</div>
