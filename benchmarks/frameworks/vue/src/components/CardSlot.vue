<script setup lang="ts">
const props = defineProps<{ title: string; badge: string }>();
</script>

<template>
  <div class="slot-card">
    <header>
      <h4>{{ props.title }}</h4>
      <span class="badge">{{ props.badge }}</span>
    </header>
    <section class="slot-body">
      <slot />
    </section>
    <footer><button type="button">Action</button></footer>
  </div>
</template>
