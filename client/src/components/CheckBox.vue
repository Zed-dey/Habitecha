<script setup>
import { ref } from 'vue';
const props = defineProps({ checked: Boolean, color: { type: String, default: 'var(--accent)' }, size: { type: Number, default: 24 }, round: { type: Boolean, default: true } });
const emit = defineEmits(['toggle']);
const burst = ref(false);
function click(e) {
  if (!props.checked) {
    burst.value = false;
    requestAnimationFrame(() => (burst.value = true));
    setTimeout(() => (burst.value = false), 700);
  }
  emit('toggle', e);
}
</script>
<template>
  <button class="cb" :class="{ checked, round, burst }" :style="{ '--c': color, width: size + 'px', height: size + 'px' }" @click.stop="click" :aria-pressed="checked" role="checkbox" :aria-checked="checked">
    <svg viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9" /></svg>
    <span class="sparks"><i v-for="n in 8" :key="n" :style="{ '--a': n * 45 + 'deg' }"></i></span>
  </button>
</template>
<style scoped>
.cb {
  position: relative;
  flex: none;
  border: 2px solid var(--border-strong);
  border-radius: 8px;
  background: var(--surface);
  cursor: pointer;
  padding: 0;
  display: grid;
  place-items: center;
  transition: background-color 0.25s var(--ease-out), border-color 0.25s, transform 0.4s var(--ease-spring);
}
.cb.round { border-radius: 50%; }
.cb:hover { border-color: var(--c); transform: scale(1.08); }
.cb:active { transform: scale(0.85); }
.cb svg { width: 70%; height: 70%; fill: none; stroke: #fff; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 22; stroke-dashoffset: 22; transition: stroke-dashoffset 0.35s var(--ease-out) 0.05s; }
.cb.checked { background: var(--c); border-color: var(--c); animation: pop 0.45s var(--ease-spring); }
.cb.checked svg { stroke-dashoffset: 0; }
.sparks { position: absolute; inset: 0; pointer-events: none; }
.sparks i { position: absolute; left: 50%; top: 50%; width: 4px; height: 4px; margin: -2px; border-radius: 50%; background: var(--c); opacity: 0; }
.cb.burst .sparks i { animation: spark 0.6s var(--ease-out) forwards; }
@keyframes spark {
  0% { opacity: 1; transform: rotate(var(--a)) translateY(0) scale(1); }
  100% { opacity: 0; transform: rotate(var(--a)) translateY(-20px) scale(0.3); }
}
/* A bigger invisible tap area than the circle itself */
.cb::before { content: ''; position: absolute; inset: -10px; }
</style>
