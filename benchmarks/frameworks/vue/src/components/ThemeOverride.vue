<script setup lang="ts">
import { provide, toRef } from 'vue';
import ThemeConsumer from './ThemeConsumer.vue';

const props = defineProps<{ ids: number[]; theme: string }>();
provide('bench-theme', toRef(props, 'theme'));
</script>

<template>
  <div class="override-branch">
    <ThemeConsumer v-for="id in props.ids" :key="id" :id="id" />
  </div>
</template>
