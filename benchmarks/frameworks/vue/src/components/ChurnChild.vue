<script setup lang="ts">
import { onUnmounted, ref, watchEffect } from 'vue';

const props = defineProps<{ id: number }>();
const c = ref(0);
watchEffect((onCleanup) => {
  void c.value;
  onCleanup(() => {});
});
onUnmounted(() => {});
</script>

<template>
  <div class="churn-child" @click="c++">
    <span>Child #{{ props.id }} ({{ c }})</span>
  </div>
</template>
