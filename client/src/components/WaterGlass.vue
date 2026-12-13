<script setup>
import { computed } from 'vue';
const props = defineProps({ ml: { type: Number, default: 0 }, goal: { type: Number, default: 2000 }, size: { type: Number, default: 130 } });
const pct = computed(() => Math.min(1, props.ml / (props.goal || 1)));
</script>
<template>
  <div class="glass-w" :style="{ width: size + 'px', height: size * 1.25 + 'px' }" :class="{ full: pct >= 1 }">
    <div class="vessel">
      <div class="water" :style="{ height: pct * 100 + '%' }">
        <svg class="wave w1" viewBox="0 0 200 20" preserveAspectRatio="none"><path d="M0 10 Q 25 0 50 10 T 100 10 T 150 10 T 200 10 V20 H0Z" /></svg>
        <svg class="wave w2" viewBox="0 0 200 20" preserveAspectRatio="none"><path d="M0 10 Q 25 0 50 10 T 100 10 T 150 10 T 200 10 V20 H0Z" /></svg>
        <span v-for="n in 6" :key="n" class="bubble" :style="{ left: n * 14 + '%', animationDelay: n * 0.7 + 's', animationDuration: 2.5 + (n % 3) + 's' }"></span>
      </div>
      <div class="label"><slot>{{ Math.round(pct * 100) }}%</slot></div>
    </div>
  </div>
</template>
<style scoped>
.glass-w { position: relative; flex: none; }
.vessel { position: absolute; inset: 0; border-radius: 14px 14px 32px 32px; border: 3px solid color-mix(in srgb, var(--cyan) 35%, var(--border-strong)); background: color-mix(in srgb, var(--cyan) 5%, var(--surface)); overflow: hidden; clip-path: polygon(0 0, 100% 0, 92% 100%, 8% 100%); }
.water { position: absolute; left: 0; right: 0; bottom: 0; background: linear-gradient(180deg, #4fd1e8, #3b82f6); transition: height 1.1s var(--ease-spring); }
.wave { position: absolute; left: 0; width: 200%; height: 14px; top: -12px; fill: #4fd1e8; animation: wave 3s linear infinite; }
.w2 { opacity: 0.5; animation-duration: 5s; animation-direction: reverse; top: -10px; }
@keyframes wave { from { transform: translateX(0); } to { transform: translateX(-50%); } }
.bubble { position: absolute; bottom: -6px; width: 6px; height: 6px; border-radius: 50%; background: rgba(255, 255, 255, 0.55); animation: bubble 3s ease-in infinite; }
@keyframes bubble { 0% { transform: translateY(0) scale(0.6); opacity: 0; } 20% { opacity: 1; } 100% { transform: translateY(-110px) scale(1.1); opacity: 0; } }
.label { position: absolute; inset: 0; display: grid; place-items: center; font-weight: 800; font-size: 20px; color: var(--text); text-shadow: 0 1px 8px var(--surface); }
.full .vessel { animation: full-glow 2.4s ease-in-out infinite; }
@keyframes full-glow { 50% { box-shadow: 0 0 24px rgba(59, 130, 246, 0.45); } }
</style>
