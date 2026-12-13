<script setup>
import { computed, ref, onMounted } from 'vue';
const props = defineProps({
  value: { type: Number, default: 0 }, // 0..1
  size: { type: Number, default: 120 },
  stroke: { type: Number, default: 12 },
  color: { type: String, default: 'url(#ring-grad)' },
  track: { type: String, default: 'var(--surface-2)' },
  gradient: { type: Array, default: () => ['#8b6cff', '#ff6b9d'] },
});
const id = `rg${Math.random().toString(36).slice(2, 8)}`;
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
      <defs>
        <linearGradient :id="id" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" :stop-color="gradient[0]" />
          <stop offset="1" :stop-color="gradient[1]" />
        </linearGradient>
      </defs>
      <circle :cx="size / 2" :cy="size / 2" :r="r" :stroke="track" :stroke-width="stroke" fill="none" />
      <circle class="bar" :cx="size / 2" :cy="size / 2" :r="r" :stroke="`url(#${id})`" :stroke-width="stroke" fill="none"
        stroke-linecap="round" :stroke-dasharray="c" :stroke-dashoffset="offset" :transform="`rotate(-90 ${size / 2} ${size / 2})`" />
    </svg>
    <div class="inner"><slot /></div>
  </div>
</template>
<style scoped>
.ring { position: relative; flex: none; }
.ring svg { display: block; overflow: visible; }
.bar { transition: stroke-dashoffset 1.2s var(--ease-out); }
.ring.done svg { animation: ring-glow 2.5s ease-in-out infinite; }
@keyframes ring-glow { 0%, 100% { filter: drop-shadow(0 0 0 transparent); } 50% { filter: drop-shadow(0 0 10px rgba(255, 107, 157, 0.55)); } }
.inner { position: absolute; inset: 0; display: grid; place-items: center; text-align: center; }
</style>
