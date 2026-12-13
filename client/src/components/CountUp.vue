<script setup>
import { ref, watch, onMounted } from 'vue';
const props = defineProps({ value: { type: Number, default: 0 }, duration: { type: Number, default: 900 }, decimals: { type: Number, default: 0 }, format: { type: Boolean, default: true } });
const shown = ref(0);
let raf;
function animate(from, to) {
  cancelAnimationFrame(raf);
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / props.duration);
    const e = 1 - Math.pow(1 - t, 4);
    shown.value = from + (to - from) * e;
    if (t < 1) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
}
onMounted(() => animate(0, props.value || 0));
watch(() => props.value, (v, old) => animate(old || 0, v || 0));
const fmt = (n) => {
  const v = Number(n.toFixed(props.decimals));
  return props.format ? v.toLocaleString(undefined, { minimumFractionDigits: props.decimals, maximumFractionDigits: props.decimals }) : v;
};
</script>
<template><span class="nums">{{ fmt(shown) }}</span></template>
