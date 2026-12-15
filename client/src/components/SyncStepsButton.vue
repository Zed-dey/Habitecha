<script setup>
// One tap to run the iPhone step Shortcut. Shown only on iPhone/iPad once a sync token exists.
import { computed, onMounted } from 'vue';
import { RefreshCw } from 'lucide-vue-next';
import { useData } from '../stores/data.js';
import { useApp } from '../stores/app.js';
import { isIOS, runStepShortcut } from '../lib/stepSync.js';

defineProps({ small: Boolean });
const data = useData();
const app = useApp();
onMounted(() => { if (isIOS) data.ensure('tokens').catch(() => {}); });

const ready = computed(() => isIOS && data.tokens.length > 0);
const lastSync = computed(() => {
  const ts = data.tokens.map((t) => t.last_used_at).filter(Boolean).sort().pop();
  if (!ts) return null;
  const d = new Date(ts);
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? `Synced ${time}` : `Synced ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
});
function sync() {
  runStepShortcut(() => {
    data.load('steps').catch(() => {});
    data.load('tokens').catch(() => {});
    app.loadStats().catch(() => {});
  });
}
</script>

<template>
  <button v-if="ready" class="btn sync-btn" :class="small ? 'sm ghost' : 'sm'" @click.stop.prevent="sync">
    <RefreshCw :size="14" /> Sync steps<span v-if="lastSync && !small" class="faint sync-when"> · {{ lastSync }}</span>
  </button>
</template>

<style scoped>
.sync-when { font-weight: 550; }
</style>
