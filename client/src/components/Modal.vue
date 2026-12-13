<script setup>
import { onMounted, onUnmounted } from 'vue';
import { X } from 'lucide-vue-next';
// `top` keeps a modal above any other open one (e.g. a question asked from inside an editor).
const props = defineProps({ open: Boolean, title: String, width: { type: Number, default: 480 }, top: Boolean });
const emit = defineEmits(['close']);
const onKey = (e) => {
  if (e.key !== 'Escape' || !props.open) return;
  if (!props.top && document.querySelector('.modal-wrap.top')) return; // the modal on top handles it
  emit('close');
};
onMounted(() => window.addEventListener('keydown', onKey));
onUnmounted(() => window.removeEventListener('keydown', onKey));
</script>
<template>
  <Teleport to="body">
    <Transition name="modal">
      <div v-if="open" class="modal-wrap" :class="{ top }" @mousedown.self="emit('close')">
        <div class="modal card" :style="{ maxWidth: width + 'px' }" role="dialog" aria-modal="true">
          <div class="modal-head">
            <h2>{{ title }}</h2>
            <button class="btn icon ghost sm" @click="emit('close')" aria-label="Close"><X :size="18" /></button>
          </div>
          <div class="modal-body"><slot /></div>
          <div v-if="$slots.footer" class="modal-foot"><slot name="footer" /></div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
<style>
.modal-wrap {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(14, 10, 30, 0.35);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
}
.modal { width: 100%; box-shadow: var(--shadow-lg); padding: 22px; max-height: 90vh; overflow: auto; }
.modal-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; }
.modal-body { display: flex; flex-direction: column; gap: 14px; }
.modal-foot { display: flex; gap: 10px; justify-content: flex-end; margin-top: 20px; }
.modal-enter-active { transition: opacity 0.3s var(--ease-out), backdrop-filter 0.3s; }
.modal-leave-active { transition: opacity 0.2s ease; }
.modal-enter-from, .modal-leave-to { opacity: 0; }
.modal-enter-active .modal { animation: modal-in 0.5s var(--ease-spring); }
.modal-leave-active .modal { transition: transform 0.2s ease; transform: scale(0.95) translateY(6px); }
@keyframes modal-in { from { transform: scale(0.9) translateY(20px); opacity: 0; } to { transform: none; opacity: 1; } }
@media (max-width: 860px) {
  .modal-wrap { place-items: end center; padding: 0; }
  .modal { border-radius: 26px 26px 0 0; max-height: 88vh; padding-bottom: calc(22px + env(safe-area-inset-bottom)); }
  .modal-enter-active .modal { animation: sheet-in 0.5s var(--ease-out); }
  @keyframes sheet-in { from { transform: translateY(100%); } to { transform: none; } }
}
.modal-wrap.top { z-index: 120; }
</style>
