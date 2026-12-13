<script setup>
/**
 * Hydration controls: one-tap glass and bottle (sizes come from the user's
 * settings and are shown on the buttons), plus a type-an-amount field that can
 * add or take away water.
 */
import { ref, computed } from 'vue';
import { Plus, Minus, GlassWater, Milk } from 'lucide-vue-next';
import { useApp } from '../stores/app.js';
import { useData } from '../stores/data.js';
import { today } from '../lib/date.js';
import { confettiFrom } from '../lib/confetti.js';

const props = defineProps({ day: { type: String, default: () => today() } });
const app = useApp();
const data = useData();
const glass = computed(() => app.user?.glass_ml || 250);
const bottle = computed(() => app.user?.bottle_ml || 500);
const goal = computed(() => app.user?.water_goal_ml || 2000);
const total = computed(() => data.waterByDay[props.day] || 0);
const amount = ref('');
const busy = ref(false);

async function change(ml, e) {
  ml = Math.round(Number(ml));
  if (!ml || busy.value) return;
  // Never take the day below zero.
  if (ml < 0) ml = -Math.min(-ml, total.value);
  if (!ml) return app.toast('Nothing to remove yet today.', 'info');
  busy.value = true;
  const before = total.value;
  try {
    await data.create('water', { day: props.day, ml });
    amount.value = '';
    if (before < goal.value && before + ml >= goal.value) {
      confettiFrom(e?.currentTarget, { count: 60 });
      app.toast('Hydration goal reached!', 'success', { icon: '💧' });
    }
  } catch (err) { app.error(err); } finally { busy.value = false; }
}
</script>

<template>
  <div class="wc">
    <div class="presets">
      <button class="preset" @click="change(glass, $event)"><GlassWater :size="18" :stroke-width="1.7" /><span><b>Glass</b><small>+{{ glass }} ml</small></span></button>
      <button class="preset" @click="change(bottle, $event)"><Milk :size="18" :stroke-width="1.7" /><span><b>Bottle</b><small>+{{ bottle }} ml</small></span></button>
    </div>
    <div class="amount">
      <button class="btn icon sm" :disabled="!amount" title="Remove this amount" @click="change(-amount, $event)"><Minus :size="16" /></button>
      <div class="ml-input"><input type="number" min="1" step="50" inputmode="numeric" v-model="amount" placeholder="Amount" @keydown.enter="change(amount, $event)" /><span>ml</span></div>
      <button class="btn icon sm add" :disabled="!amount" title="Add this amount" @click="change(amount, $event)"><Plus :size="16" /></button>
    </div>
  </div>
</template>

<style scoped>
.wc { display: flex; flex-direction: column; gap: 8px; }
.presets { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.preset { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 9px; border: 1px solid color-mix(in srgb, var(--water) 30%, var(--border)); background: color-mix(in srgb, var(--water) 7%, var(--surface)); color: var(--water); cursor: pointer; text-align: left; transition: transform 0.25s var(--ease-spring), background 0.2s; }
.preset:hover { background: color-mix(in srgb, var(--water) 13%, var(--surface)); }
.preset:active { transform: scale(0.95); }
.preset span { display: flex; flex-direction: column; line-height: 1.2; }
.preset b { font-size: 13px; font-weight: 650; color: var(--text); }
.preset small { font-size: 11.5px; color: var(--text-2); }
.amount { display: flex; align-items: center; gap: 6px; }
.ml-input { flex: 1; display: flex; align-items: center; border: 1px solid var(--border-strong); border-radius: 9px; background: var(--surface); padding: 0 10px; min-width: 0; }
.ml-input:focus-within { border-color: var(--water); box-shadow: 0 0 0 3px color-mix(in srgb, var(--water) 15%, transparent); }
.ml-input input { flex: 1; min-width: 0; border: none; outline: none; background: none; padding: 7px 0; font-size: 14px; }
.ml-input span { font-size: 12px; color: var(--text-3); }
.add:not(:disabled) { background: var(--water); border-color: var(--water); color: #fff; }
</style>
