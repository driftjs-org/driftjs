<script setup lang="ts">
import { ref } from 'vue';
const props = defineProps<{ id: number }>();
const c = ref(props.id);
</script>

<template>
  <div class="vue-comp-instance" @click="c++">
    <span>Component #{{ props.id }} (State: {{ c }})</span>
  </div>
</template>
