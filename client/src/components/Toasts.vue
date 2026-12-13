<script setup>
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-vue-next';
import { useApp } from '../stores/app.js';
const app = useApp();
const icons = { success: CheckCircle2, error: AlertCircle, info: Info };
</script>
<template>
  <div class="toasts">
    <TransitionGroup name="toast">
      <div v-for="t in app.toasts" :key="t.id" class="toast glass" :class="t.type">
        <span v-if="t.icon" class="emoji">{{ t.icon }}</span>
        <component v-else :is="icons[t.type] || Info" :size="18" class="ti" />
        <span class="msg">{{ t.message }}</span>
        <button v-if="t.action" class="btn sm soft" @click="t.action.run(); app.dismiss(t.id)">{{ t.action.label }}</button>
        <button class="x" @click="app.dismiss(t.id)"><X :size="14" /></button>
      </div>
    </TransitionGroup>
  </div>
</template>
<style scoped>
.toasts { position: fixed; top: 18px; left: 50%; transform: translateX(-50%); z-index: 200; display: flex; flex-direction: column; gap: 8px; align-items: center; width: min(440px, calc(100vw - 24px)); pointer-events: none; }
.toast { pointer-events: auto; display: flex; align-items: center; gap: 10px; padding: 11px 12px 11px 14px; border-radius: 16px; border: 1px solid var(--border); box-shadow: var(--shadow-lg); font-weight: 600; font-size: 14px; width: 100%; }
.toast .ti { color: var(--primary); flex: none; }
.toast.success .ti { color: var(--mint); }
.toast.error .ti { color: var(--red); }
.emoji { font-size: 18px; animation: wiggle 0.6s ease 0.2s; }
.msg { flex: 1; }
.x { background: none; border: none; color: var(--text-3); cursor: pointer; padding: 4px; display: grid; }
.toast-enter-active { transition: transform 0.5s var(--ease-spring), opacity 0.3s; }
.toast-leave-active { transition: transform 0.25s ease, opacity 0.2s; }
.toast-enter-from { transform: translateY(-30px) scale(0.9); opacity: 0; }
.toast-leave-to { transform: translateY(-12px) scale(0.95); opacity: 0; }
.toast-move { transition: transform 0.4s var(--ease-out); }
</style>
