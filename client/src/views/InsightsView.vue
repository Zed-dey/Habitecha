<script setup>
import { INSIGHT_ICONS, Sparkles } from '../lib/icons.js';
import { ref, computed, watch, onMounted } from 'vue';
import { TrendingUp, TrendingDown, Lightbulb, BarChart3 } from 'lucide-vue-next';
import { useApp } from '../stores/app.js';
import { api } from '../lib/api.js';
import { parseDay, fmtDuration } from '../lib/date.js';
import Segmented from '../components/Segmented.vue';
import LineChart from '../components/LineChart.vue';
import BarChart from '../components/BarChart.vue';

const app = useApp();
const days = ref(60);
const data = ref(null);
const loading = ref(true);
async function load() {
  loading.value = true;
  try { data.value = await api.get(`/insights?days=${days.value}`); } catch (e) { app.error(e); } finally { loading.value = false; }
}
watch(days, load);
onMounted(load);

const labels = computed(() => data.value?.series.map((d) => parseDay(d.day).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })) || []);
// Rolling 7-day average smooths noisy daily values
const roll = (arr) => arr.map((_, i) => {
  const w = arr.slice(Math.max(0, i - 6), i + 1).filter((v) => v != null);
  return w.length ? w.reduce((a, b) => a + b, 0) / w.length : null;
});
const tasksSeries = computed(() => roll(data.value?.series.map((d) => d.tasks) || []));
const focusSeries = computed(() => roll(data.value?.series.map((d) => d.focus) || []));
const stepsSeries = computed(() => roll(data.value?.series.map((d) => d.steps) || []));
const dowBars = computed(() => {
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const order = [1, 2, 3, 4, 5, 6, 0];
  const max = Math.max(...(data.value?.by_dow || [0]));
  return order.map((i) => ({ label: names[i], value: data.value?.by_dow[i] || 0, highlight: (data.value?.by_dow[i] || 0) === max && max > 0, tip: `${(data.value?.by_dow[i] || 0).toFixed(1)} tasks` }));
});
const fmtVal = (v, unit) => (unit === 'steps' ? Math.round(v).toLocaleString() : unit?.includes('min') ? fmtDuration(v) : v.toFixed(1));
</script>

<template>
  <div class="page">
    <header class="page-head">
      <div><div class="eyebrow">How your days connect</div><h1>Insights</h1></div>
      <span class="spacer"></span>
      <Segmented v-model="days" :options="[{ value: 30, label: '30d' }, { value: 60, label: '60d' }, { value: 90, label: '90d' }]" />
    </header>

    <Transition name="fade" mode="out-in">
      <div v-if="loading" key="l" class="grid cols-2"><div v-for="n in 4" :key="n" class="skeleton" style="height: 170px"></div></div>
      <div v-else-if="data" :key="days" class="col" style="gap: 22px">
        <div v-if="!data.insights.length" class="card empty">
          <span class="emoji">🔭</span>
          <h3>Patterns need a little data</h3>
          <p class="small">Log tasks, steps, habits and focus for a couple of weeks. Insights appear once there are at least 3 days on each side of a comparison.</p>
        </div>
        <div v-else class="insight-grid stagger">
          <article v-for="(ins, i) in data.insights" :key="ins.id" class="card insight hover" :class="ins.tone" :style="{ '--i': i }">
            <div class="row ins-top">
              <span class="ins-emoji"><component :is="INSIGHT_ICONS[ins.id] || Sparkles" :size="20" :stroke-width="1.7" /></span>
              <span class="spacer"></span>
              <span v-if="ins.pct !== null" class="delta" :class="ins.tone">
                <TrendingUp v-if="ins.pct >= 0" :size="15" /><TrendingDown v-else :size="15" /> {{ ins.pct > 0 ? '+' : '' }}{{ ins.pct }}%
              </span>
            </div>
            <p class="ins-text">{{ ins.text }}</p>
            <div v-if="ins.a" class="compare">
              <div class="cmp-row">
                <span class="tiny bold">{{ ins.a.label }}</span>
                <div class="cmp-bar"><span class="a" :style="{ width: (ins.a.value / Math.max(ins.a.value, ins.b.value, 0.001)) * 100 + '%' }"></span></div>
                <span class="tiny nums">{{ fmtVal(ins.a.value, ins.a.unit) }}</span>
              </div>
              <div class="cmp-row">
                <span class="tiny bold faint">{{ ins.b.label }}</span>
                <div class="cmp-bar"><span class="b" :style="{ width: (ins.b.value / Math.max(ins.a.value, ins.b.value, 0.001)) * 100 + '%' }"></span></div>
                <span class="tiny nums faint">{{ fmtVal(ins.b.value, ins.b.unit) }}</span>
              </div>
              <div class="tiny faint unit">{{ ins.a.unit }}</div>
            </div>
          </article>
        </div>

        <div class="grid cols-2">
          <section class="card span-2">
            <div class="card-title"><BarChart3 :size="17" /> Tasks done vs focus minutes <span class="tiny faint">(7-day average)</span></div>
            <div class="legend row"><span><i style="background: var(--text)"></i>Tasks/day</span><span><i style="background: var(--violet)"></i>Focus min/10</span></div>
            <LineChart :labels="labels" :series="[{ label: 'Tasks', color: 'var(--text)', values: tasksSeries }, { label: 'Focus (min/10)', color: 'var(--violet)', values: focusSeries.map((v) => (v == null ? null : v / 10)) }]" :format="(v) => v.toFixed(1)" :height="200" />
          </section>
          <section class="card">
            <div class="card-title">Steps <span class="tiny faint">(7-day average)</span></div>
            <LineChart :labels="labels" :series="[{ label: 'Steps', color: 'var(--mint)', values: stepsSeries }]" :height="160" />
          </section>
          <section class="card">
            <div class="card-title"><Lightbulb :size="17" /> Tasks by weekday</div>
            <BarChart :data="dowBars" :height="160" color="var(--text-2)" :format="(v) => v.toFixed(1)" />
          </section>
        </div>
        <p class="tiny faint">Based on {{ data.active_days }} active days. Correlation is not causation, but it's a good place to start experimenting.</p>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.insight-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px; }
.insight { display: flex; flex-direction: column; gap: 12px; position: relative; overflow: hidden; }
.ins-emoji { width: 38px; height: 38px; display: grid; place-items: center; border-radius: 9px; background: var(--surface-2); color: var(--text-2); transition: transform 0.5s var(--ease-spring); }
.insight:hover .ins-emoji { transform: rotate(-6deg); }
.delta { display: inline-flex; align-items: center; gap: 4px; font-weight: 600; font-size: 13px; padding: 3px 8px; border-radius: 6px; }
.delta.good { color: var(--mint); background: color-mix(in srgb, var(--mint) 12%, transparent); }
.delta.warn { color: var(--amber); background: color-mix(in srgb, var(--amber) 13%, transparent); }
.ins-text { font-size: 15.5px; font-weight: 550; line-height: 1.45; }
.compare { display: flex; flex-direction: column; gap: 6px; }
.cmp-row { display: grid; grid-template-columns: 100px 1fr 60px; align-items: center; gap: 8px; }
.cmp-bar { height: 5px; border-radius: 99px; background: var(--surface-2); overflow: hidden; }
.cmp-bar span { display: block; height: 100%; border-radius: inherit; animation: grow-x 1s var(--ease-out) both 0.3s; transform-origin: left; }
.cmp-bar .a { background: var(--text); }
.cmp-bar .b { background: var(--border-strong); }
@keyframes grow-x { from { transform: scaleX(0); } }
.unit { text-align: right; }
.legend { gap: 16px; font-size: 12px; font-weight: 600; color: var(--text-2); margin: -6px 0 10px; }
.legend i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 6px; vertical-align: -1px; }
</style>
