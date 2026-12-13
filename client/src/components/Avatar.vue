<script setup>
import { computed } from 'vue';
const props = defineProps({ name: String, color: { type: String, default: '#7069c9' }, size: { type: Number, default: 36 }, online: { type: Boolean, default: false } });
const initials = computed(() => (props.name || '?').split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase());
</script>
<template>
  <span class="avatar" :style="{ width: size + 'px', height: size + 'px', fontSize: size * 0.38 + 'px', '--c': color }">
    {{ initials }}
    <span v-if="online" class="online"></span>
  </span>
</template>
<style scoped>
.avatar {
  position: relative;
  flex: none;
  display: inline-grid;
  place-items: center;
  border-radius: 50%;
  font-weight: 650;
  color: var(--c);
  background: color-mix(in srgb, var(--c) 16%, var(--surface));
}
.online { position: absolute; right: -2px; bottom: -2px; width: 30%; height: 30%; border-radius: 50%; background: var(--mint); border: 2px solid var(--surface); }
</style>
