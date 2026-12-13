<script setup>
import { computed, ref, onMounted } from 'vue';
/** Animated bar chart. data: [{label, value, highlight?}] */
const props = defineProps({
  data: { type: Array, default: () => [] },
  height: { type: Number, default: 160 },
  goal: { type: Number, default: null },
  color: { type: String, default: 'var(--primary)' },
  goalColor: { type: String, default: 'var(--pink)' },
  format: { type: Function, default: (v) => Math.round(v).toLocaleString() },
  labelEvery: { type: Number, default: 1 },
});
const max = computed(() => Math.max(props.goal || 0, ...props.data.map((d) => d.value || 0), 1) * 1.08);
const grown = ref(false);
onMounted(() => requestAnimationFrame(() => setTimeout(() => (grown.value = true), 60)));
const hover = ref(null);
</script>
<template>
  <div class="bars" :style="{ height: height + 'px' }">
    <div v-if="goal" class="goal" :style="{ bottom: (goal / max) * 100 + '%', '--gc': goalColor }"><span>Goal {{ format(goal) }}</span></div>
    <div v-for="(d, i) in data" :key="d.label + i" class="bar-col" @mouseenter="hover = i" @mouseleave="hover = null">
      <Transition name="tip"><div v-if="hover === i" class="tip">{{ d.tip || format(d.value || 0) }}</div></Transition>
      <div class="bar" :class="{ hit: goal && d.value >= goal, hl: d.highlight, empty: !d.value }"
        :style="{ height: grown ? Math.max(d.value ? 3 : 0, ((d.value || 0) / max) * 100) + '%' : '0%', transitionDelay: i * 18 + 'ms', '--bc': d.color || color }"></div>
      <div class="lbl" :class="{ hl: d.highlight }">{{ i % labelEvery === 0 || d.highlight ? d.label : '' }}</div>
    </div>
  </div>
</template>
<style scoped>
.bars { position: relative; display: flex; align-items: flex-end; gap: 4px; padding-bottom: 20px; }
.bar-col { position: relative; flex: 1; height: 100%; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; min-width: 0; }
.bar { width: 100%; max-width: 30px; border-radius: 7px 7px 4px 4px; background: color-mix(in srgb, var(--bc) 35%, transparent); transition: height 0.9s var(--ease-out), background-color 0.3s, transform 0.25s var(--ease-spring); transform-origin: bottom; }
.bar.hit { background: var(--bc); box-shadow: 0 4px 14px color-mix(in srgb, var(--bc) 40%, transparent); }
.bar.hl { background: var(--grad); }
.bar-col:hover .bar { transform: scaleX(1.12); }
.lbl { position: absolute; bottom: -20px; font-size: 10.5px; font-weight: 600; color: var(--text-3); white-space: nowrap; }
.lbl.hl { color: var(--primary); font-weight: 800; }
.goal { position: absolute; left: 0; right: 0; border-top: 2px dashed var(--gc); z-index: 1; pointer-events: none; transition: bottom 0.8s var(--ease-out); }
.goal span { position: absolute; right: 0; top: -20px; font-size: 10.5px; font-weight: 700; color: var(--gc); background: var(--surface); padding: 0 4px; border-radius: 4px; }
.tip { position: absolute; bottom: calc(100% + 4px); z-index: 5; background: var(--text); color: var(--bg); font-size: 11.5px; font-weight: 700; padding: 3px 8px; border-radius: 8px; white-space: nowrap; pointer-events: none; }
.tip-enter-active { transition: all 0.25s var(--ease-spring); }
.tip-enter-from { opacity: 0; transform: translateY(4px) scale(0.9); }
</style>
