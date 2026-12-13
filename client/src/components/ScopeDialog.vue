<script setup>
import { computed } from 'vue';
import { Repeat } from 'lucide-vue-next';
import Modal from './Modal.vue';
import { scopePrompt, answerScope } from '../lib/scope.js';

const verb = computed(() => (scopePrompt.action === 'delete' ? 'Delete' : scopePrompt.action === 'move' ? 'Move' : 'Change'));
const options = computed(() => [
  scopePrompt.allowOne && { value: 'one', label: 'Just this one', hint: 'Other days stay as they are.' },
  { value: 'following', label: 'This and following', hint: 'From this day on.' },
  { value: 'all', label: 'All events in the series', hint: scopePrompt.action === 'delete' ? 'Removes every occurrence.' : 'Past and future occurrences.' },
].filter(Boolean));
</script>

<template>
  <Modal :open="scopePrompt.open" :title="`${verb} repeating event`" :width="400" top @close="answerScope(null)">
    <p class="small muted intro"><Repeat :size="14" /> This event repeats. What should this apply to?</p>
    <div class="col opts">
      <button v-for="(o, i) in options" :key="o.value" class="opt" :class="{ danger: scopePrompt.action === 'delete' }" :style="{ '--i': i }" @click="answerScope(o.value)">
        <span class="bold">{{ o.label }}</span><span class="tiny faint">{{ o.hint }}</span>
      </button>
    </div>
    <template #footer><span class="spacer"></span><button class="btn ghost" @click="answerScope(null)">Cancel</button></template>
  </Modal>
</template>

<style scoped>
.intro { display: flex; align-items: center; gap: 6px; margin: 0 0 12px; }
.opts { gap: 8px; }
.opt { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; text-align: left; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--border); background: var(--surface); cursor: pointer; transition: border-color 0.2s, transform 0.2s var(--ease-out), background 0.2s; animation: rise-in 0.35s var(--ease-out) both; animation-delay: calc(var(--i) * 40ms); }
.opt:hover { border-color: var(--primary); transform: translateX(2px); }
.opt.danger:hover { border-color: var(--red); }
</style>
