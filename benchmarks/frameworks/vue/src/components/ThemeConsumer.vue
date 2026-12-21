<script setup lang="ts">
import { inject, ref, type Ref } from 'vue';
const props = defineProps<{ id: number }>();
const theme = inject<Ref<string>>('bench-theme', ref('root-0'));
</script>

<template>
  <span class="theme-consumer" :data-id="props.id">{{ theme }}</span>
</template>
