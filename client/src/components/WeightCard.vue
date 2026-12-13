<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import { Scale, Check, Trash2, TrendingDown, TrendingUp, Ruler, Pencil } from 'lucide-vue-next';
import { useApp } from '../stores/app.js';
import { useData } from '../stores/data.js';
import { today, addDays, range, fmtLongDate, parseDay } from '../lib/date.js';
import { toDisplayWeight, fromDisplayWeight, weightUnit, fmtWeight, fmtHeight, bmi, bmiBand, BMI_BANDS, healthyRange, CM_PER_IN } from '../lib/body.js';
import LineChart from './LineChart.vue';
import Segmented from './Segmented.vue';

const app = useApp();
const data = useData();
const t = today();
onMounted(() => data.ensure('weights'));

const units = computed(() => app.user?.units || 'metric');
const unit = computed(() => weightUnit(units.value));
async function setUnits(u) {
  try { await app.updateMe({ units: u }); } catch (e) { app.error(e); }
}

// ---------- Entry ----------
const entryDays = computed(() => range(addDays(t, -30), t).reverse());
const day = ref(t);
const value = ref('');
const latest = computed(() => data.weights[data.weights.length - 1] || null);
watch([day, () => data.weights, units], () => {
  const w = data.weights.find((x) => x.day === day.value);
  value.value = w ? toDisplayWeight(w.kg, units.value).toFixed(1) : '';
}, { immediate: true });
async function save() {
  const v = Number(value.value);
  if (!v) return;
  try {
    await data.setWeight(day.value, fromDisplayWeight(v, units.value));
    app.toast(`Weight saved for ${fmtLongDate(day.value)}`, 'success', { icon: '⚖️' });
  } catch (e) { app.error(e); }
}

// ---------- Height ----------
const editingHeight = ref(false);
const hCm = ref('');
const hFt = ref('');
const hIn = ref('');
function startHeight() {
  const cm = app.user?.height_cm;
  hCm.value = cm ? Math.round(cm) : '';
  const totalIn = cm ? Math.round(cm / CM_PER_IN) : '';
  hFt.value = cm ? Math.floor(totalIn / 12) : '';
  hIn.value = cm ? totalIn % 12 : '';
  editingHeight.value = true;
}
async function saveHeight() {
  const cm = units.value === 'imperial' ? (Number(hFt.value || 0) * 12 + Number(hIn.value || 0)) * CM_PER_IN : Number(hCm.value);
  if (!cm) return;
  try {
    await app.updateMe({ height_cm: Math.round(cm * 10) / 10 });
    editingHeight.value = false;
  } catch (e) { app.error(e); }
}

// ---------- BMI ----------
const height = computed(() => app.user?.height_cm || null);
const currentBmi = computed(() => (latest.value && height.value ? bmi(latest.value.kg, height.value) : null));
const band = computed(() => (currentBmi.value ? bmiBand(currentBmi.value) : null));
const SCALE = [15, 40];
const pos = (v) => Math.min(100, Math.max(0, ((v - SCALE[0]) / (SCALE[1] - SCALE[0])) * 100));
const bands = BMI_BANDS.map((b, i) => {
  const from = i === 0 ? SCALE[0] : BMI_BANDS[i - 1].max;
  const to = Math.min(b.max, SCALE[1]);
  return { ...b, width: pos(to) - pos(from) };
});
const healthy = computed(() => (height.value ? healthyRange(height.value) : null));

// ---------- Trend ----------
const span = ref(90);
const spans = [{ value: 30, label: '30d' }, { value: 90, label: '90d' }, { value: 365, label: '1y' }];
const points = computed(() => data.weights.filter((w) => w.day >= addDays(t, -span.value)));
const change = computed(() => {
  if (points.value.length < 2) return null;
  return points.value[points.value.length - 1].kg - points.value[0].kg;
});
const chartLabels = computed(() => points.value.map((w) => fmtLongDate(w.day)));
const chartValues = computed(() => points.value.map((w) => Math.round(toDisplayWeight(w.kg, units.value) * 10) / 10));
const recent = computed(() => [...data.weights].reverse().slice(0, 5));
const shortDay = (d) => parseDay(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
</script>

<template>
  <section class="card weight-card">
    <div class="card-title">
      <span class="icon-bubble"><Scale :size="17" /></span> Weight
      <span class="spacer"></span>
      <Segmented :model-value="units" :options="[{ value: 'metric', label: 'kg' }, { value: 'imperial', label: 'lb' }]" @update:model-value="setUnits" />
    </div>

    <div class="w-grid">
      <!-- Current + BMI -->
      <div class="col" style="gap: 14px">
        <div class="row" style="gap: 14px; align-items: flex-end">
          <div>
            <div class="tiny faint">Latest</div>
            <div class="w-big nums">{{ latest ? toDisplayWeight(latest.kg, units).toFixed(1) : '—' }}<span class="w-unit">{{ unit }}</span></div>
            <div v-if="latest" class="tiny faint">{{ fmtLongDate(latest.day) }}</div>
          </div>
          <span v-if="change !== null" class="chip" :title="`Change over ${span} days`">
            <TrendingDown v-if="change < 0" :size="13" /><TrendingUp v-else :size="13" />
            {{ change > 0 ? '+' : '' }}{{ toDisplayWeight(change, units).toFixed(1) }} {{ unit }}
          </span>
        </div>

        <div class="bmi">
          <template v-if="currentBmi">
            <div class="row" style="gap: 8px; align-items: baseline">
              <span class="tiny faint">BMI</span>
              <span class="bmi-num nums">{{ currentBmi.toFixed(1) }}</span>
              <span class="bmi-label" :style="{ color: band.color }">{{ band.label }}</span>
            </div>
            <div class="scale">
              <span v-for="b in bands" :key="b.label" class="seg" :style="{ width: b.width + '%', background: b.color }"></span>
              <span class="marker" :style="{ left: pos(currentBmi) + '%' }"></span>
            </div>
            <div class="scale-labels tiny faint"><span :style="{ left: pos(18.5) + '%' }">18.5</span><span :style="{ left: pos(25) + '%' }">25</span><span :style="{ left: pos(30) + '%' }">30</span></div>
            <p v-if="healthy" class="tiny faint" style="margin-top: 14px">
              At {{ fmtHeight(height, units) }}, a healthy-weight BMI is about {{ fmtWeight(healthy[0], units, 0) }}–{{ fmtWeight(healthy[1], units, 0) }}.
              BMI is a rough guide: it doesn't account for muscle, age or build.
              <button class="link-btn" @click="startHeight">Change height</button>
            </p>
          </template>
          <div v-else-if="!height && !editingHeight" class="no-height">
            <Ruler :size="16" /> <span class="small">Add your height to see your BMI.</span>
            <button class="btn sm" @click="startHeight">Add height</button>
          </div>
          <p v-else-if="!latest" class="small faint">Log a weight to see your BMI.</p>
          <Transition name="fade">
            <div v-if="editingHeight" class="row height-row">
              <template v-if="units === 'imperial'">
                <div class="unit-input"><input type="number" min="3" max="8" v-model="hFt" placeholder="5" /><span>ft</span></div>
                <div class="unit-input"><input type="number" min="0" max="11" v-model="hIn" placeholder="9" /><span>in</span></div>
              </template>
              <div v-else class="unit-input"><input type="number" min="50" max="280" v-model="hCm" placeholder="175" @keydown.enter="saveHeight" /><span>cm</span></div>
              <button class="btn icon sm primary" @click="saveHeight"><Check :size="16" /></button>
            </div>
          </Transition>
        </div>
      </div>

      <!-- Log -->
      <div class="col" style="gap: 8px">
        <div class="tiny faint">Log a weight</div>
        <select class="select" v-model="day">
          <option v-for="d in entryDays" :key="d" :value="d">{{ fmtLongDate(d) }}</option>
        </select>
        <div class="row" style="gap: 6px">
          <div class="unit-input" style="flex: 1"><input type="number" min="1" step="0.1" inputmode="decimal" v-model="value" :placeholder="unit === 'kg' ? '72.5' : '160'" @keydown.enter="save" /><span>{{ unit }}</span></div>
          <button class="btn primary sm" :disabled="!value" @click="save"><Check :size="15" /> Save</button>
        </div>
        <TransitionGroup name="list" tag="div" class="w-log">
          <div v-for="w in recent" :key="w.day" class="wl-row">
            <span class="small">{{ shortDay(w.day) }}</span>
            <span class="spacer"></span>
            <span class="small bold nums">{{ fmtWeight(w.kg, units) }}</span>
            <button class="btn icon sm ghost" title="Edit" @click="day = w.day"><Pencil :size="13" /></button>
            <button class="btn icon sm ghost" title="Delete" @click="data.removeWeight(w.day).catch(app.error)"><Trash2 :size="13" /></button>
          </div>
        </TransitionGroup>
      </div>
    </div>

    <div class="trend">
      <div class="row" style="margin-bottom: 8px"><span class="small bold">Trend</span><span class="spacer"></span><Segmented v-model="span" :options="spans" /></div>
      <LineChart v-if="points.length >= 2" :key="span + units + points.length" :labels="chartLabels" :zero="false" dots :height="150"
        :series="[{ label: 'Weight', color: 'var(--text)', values: chartValues }]" :format="(v) => `${v.toFixed(1)} ${unit}`" />
      <p v-else class="small faint">Log at least two weights to see a trend.</p>
    </div>
  </section>
</template>

<style scoped>
.w-grid { display: grid; grid-template-columns: 1.2fr 1fr; gap: 28px; margin-bottom: 20px; }
.w-big { font-size: 34px; font-weight: 650; letter-spacing: -0.02em; line-height: 1.1; }
.w-unit { font-size: 15px; font-weight: 600; color: var(--text-3); margin-left: 4px; }
.bmi-num { font-size: 20px; font-weight: 650; }
.bmi-label { font-size: 13px; font-weight: 650; }
.scale { position: relative; display: flex; height: 8px; border-radius: 99px; overflow: visible; margin-top: 8px; }
.seg { height: 100%; opacity: 0.75; }
.seg:first-child { border-radius: 99px 0 0 99px; }
.seg:last-of-type { border-radius: 0 99px 99px 0; }
.marker { position: absolute; top: -4px; width: 4px; height: 16px; margin-left: -2px; border-radius: 2px; background: var(--text); box-shadow: 0 0 0 2px var(--surface); transition: left 0.8s var(--ease-spring); }
.scale-labels { position: relative; height: 14px; margin-top: 4px; }
.scale-labels span { position: absolute; transform: translateX(-50%); }
.no-height { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; color: var(--text-2); }
.height-row { gap: 6px; margin-top: 10px; }
.unit-input { display: flex; align-items: center; border: 1px solid var(--border-strong); border-radius: 9px; background: var(--surface); padding: 0 10px; min-width: 0; }
.unit-input:focus-within { border-color: var(--text-2); box-shadow: 0 0 0 3px var(--primary-soft); }
.unit-input input { width: 100%; min-width: 40px; border: none; outline: none; background: none; padding: 8px 0; }
.unit-input span { font-size: 12px; color: var(--text-3); margin-left: 4px; }
.link-btn { border: none; background: none; padding: 0; color: var(--text-2); text-decoration: underline; cursor: pointer; font: inherit; }
.w-log { position: relative; margin-top: 4px; }
.wl-row { display: flex; align-items: center; gap: 4px; padding: 2px 0; border-bottom: 1px solid var(--border); }
.wl-row:last-child { border-bottom: none; }
.trend { border-top: 1px solid var(--border); padding-top: 14px; }
@media (max-width: 860px) { .w-grid { grid-template-columns: 1fr; } }
</style>
