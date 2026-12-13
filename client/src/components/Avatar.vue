<script setup>
import { computed } from 'vue';
const props = defineProps({ name: String, color: { type: String, default: '#7c5cff' }, size: { type: Number, default: 36 }, online: { type: Boolean, default: false } });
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
  border-radius: 35%;
  font-weight: 750;
  color: #fff;
  background: linear-gradient(135deg, var(--c), color-mix(in srgb, var(--c) 60%, #ff6b9d));
  box-shadow: 0 4px 12px color-mix(in srgb, var(--c) 35%, transparent);
}
.online { position: absolute; right: -2px; bottom: -2px; width: 30%; height: 30%; border-radius: 50%; background: var(--mint); border: 2px solid var(--surface); }
</style>
