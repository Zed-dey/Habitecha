<script setup>
import { computed, ref, onMounted } from 'vue';
const props = defineProps({
  value: { type: Number, default: 0 }, // 0..1
  size: { type: Number, default: 120 },
  stroke: { type: Number, default: 12 },
  color: { type: String, default: 'url(#ring-grad)' },
  track: { type: String, default: 'var(--surface-2)' },
  gradient: { type: Array, default: () => ['var(--text)', 'var(--text)'] },
});
// Solid stroke: an explicit colour wins, otherwise the first entry of `gradient`.
const stroke_ = computed(() => (props.color !== 'url(#ring-grad)' ? props.color : props.gradient[0]));
const r = computed(() => (props.size - props.stroke) / 2);
const c = computed(() => 2 * Math.PI * r.value);
const mounted = ref(false);
onMounted(() => requestAnimationFrame(() => (mounted.value = true)));
const offset = computed(() => c.value * (1 - (mounted.value ? Math.min(1, Math.max(0, props.value)) : 0)));
const done = computed(() => props.value >= 1);
</script>
<template>
  <div class="ring" :class="{ done }" :style="{ width: size + 'px', height: size + 'px' }">
    <svg :width="size" :height="size" :viewBox="`0 0 ${size} ${size}`">
      <circle :cx="size / 2" :cy="size / 2" :r="r" :stroke="track" :stroke-width="stroke" fill="none" />
      <circle class="bar" :cx="size / 2" :cy="size / 2" :r="r" :stroke="stroke_" :stroke-width="stroke" fill="none"
        stroke-linecap="round" :stroke-dasharray="c" :stroke-dashoffset="offset" :transform="`rotate(-90 ${size / 2} ${size / 2})`" />
    </svg>
    <div class="inner"><slot /></div>
  </div>
</template>
<style scoped>
.ring { position: relative; flex: none; }
.ring svg { display: block; overflow: visible; }
.bar { transition: stroke-dashoffset 1.2s var(--ease-out); }
.ring.done { animation: pop 0.6s var(--ease-spring); }
.inner { position: absolute; inset: 0; display: grid; place-items: center; text-align: center; }
</style>
