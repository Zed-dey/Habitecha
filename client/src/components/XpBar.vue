<script setup>
import { computed } from 'vue';
import { useApp } from '../stores/app.js';
import CountUp from './CountUp.vue';
defineProps({ compact: Boolean });
const app = useApp();
const s = computed(() => app.stats);
</script>
<template>
  <div class="xp" :class="{ compact }">
    <div class="row xp-top">
      <span class="lvl">Lv {{ s?.level ?? 1 }}</span>
      <span class="tiny faint nums"><CountUp :value="s?.xp || 0" /> XP</span>
      <span class="spacer"></span>
      <span class="tiny week" title="Weekly score">⚡ <CountUp :value="s?.weekly_score || 0" /></span>
    </div>
    <div class="bar"><span :style="{ width: Math.round((s?.progress || 0) * 100) + '%' }"></span></div>
  </div>
</template>
<style scoped>
.xp-top { gap: 8px; margin-bottom: 6px; }
.lvl { font-weight: 650; font-size: 12px; padding: 1px 7px; border-radius: 6px; background: var(--primary); color: var(--on-primary); }
.week { font-weight: 600; color: var(--text-2); }
.bar { height: 4px; border-radius: 99px; background: var(--surface-2); overflow: hidden; }
.bar span { display: block; height: 100%; border-radius: inherit; background: var(--accent); transition: width 1.2s var(--ease-out); }
</style>
