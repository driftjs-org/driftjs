<script setup lang="ts">
import { inject, ref, type Ref } from 'vue';
import ContextLayer from './ContextLayer.vue';

const props = defineProps<{ depth: number; onRender: () => void }>();
props.onRender();
const val = inject<Ref<number>>('bench-depth', ref(0));
</script>

<template>
  <div class="ctx-layer">
    <span v-if="props.depth <= 1" class="ctx-leaf-value">Leaf Context Value: {{ val }}</span>
    <ContextLayer v-else :depth="props.depth - 1" :on-render="props.onRender" />
  </div>
</template>
