<script setup>
import { ref, computed, onMounted } from 'vue';
import { Footprints, Droplets, Dumbbell, Smartphone, Plus, Trash2, Pencil, Check, Flame, Route } from 'lucide-vue-next';
import { useApp } from '../stores/app.js';
import { useData } from '../stores/data.js';
import { today, addDays, range, parseDay, relDay, fmtTime, fmtDuration } from '../lib/date.js';
import { confettiFrom } from '../lib/confetti.js';
import ProgressRing from '../components/ProgressRing.vue';
import CountUp from '../components/CountUp.vue';
import BarChart from '../components/BarChart.vue';
import WaterGlass from '../components/WaterGlass.vue';
import Modal from '../components/Modal.vue';

const app = useApp();
const data = useData();
const t = today();
onMounted(() => data.ensure('workouts'));

// ---------- Steps ----------
const stepGoal = computed(() => app.user?.step_goal || 8000);
const stepsToday = computed(() => data.stepsByDay[t] || 0);
const stepSource = computed(() => data.steps.find((s) => s.day === t)?.source);
const editingSteps = ref(false);
const stepInput = ref('');
const stepDay = ref(t);
function startEditSteps() {
  stepInput.value = data.stepsByDay[stepDay.value] || '';
  editingSteps.value = true;
}
async function saveSteps(e) {
  const n = Number(stepInput.value);
  if (!Number.isFinite(n) || n < 0) return;
  const before = data.stepsByDay[stepDay.value] || 0;
  try {
    await data.setSteps(stepDay.value, n);
    editingSteps.value = false;
    if (before < stepGoal.value && n >= stepGoal.value) {
      confettiFrom(e?.currentTarget, { count: 70 });
      app.toast('Step goal smashed!', 'success', { icon: '👟' });
    }
  } catch (err) { app.error(err); }
}
const stepBars = computed(() => range(addDays(t, -13), t).map((d) => ({
  label: parseDay(d).toLocaleDateString(undefined, { weekday: 'narrow' }),
  value: data.stepsByDay[d] || 0,
  highlight: d === t,
  tip: `${relDay(d)}: ${(data.stepsByDay[d] || 0).toLocaleString()}`,
})));
const stepAvg = computed(() => Math.round(stepBars.value.slice(-7).reduce((s, b) => s + b.value, 0) / 7));

// ---------- Water ----------
const waterGoal = computed(() => app.user?.water_goal_ml || 2000);
const waterToday = computed(() => data.waterByDay[t] || 0);
const waterLog = computed(() => data.water.filter((w) => w.day === t).sort((a, b) => b.created_at.localeCompare(a.created_at)));
const customMl = ref('');
async function addWater(ml, e) {
  if (!ml) return;
  const before = waterToday.value;
  try {
    await data.create('water', { day: t, ml: Number(ml) });
    customMl.value = '';
    if (before < waterGoal.value && before + Number(ml) >= waterGoal.value) {
      confettiFrom(e?.currentTarget, { count: 60 });
      app.toast('Hydration goal reached!', 'success', { icon: '💧' });
    }
  } catch (err) { app.error(err); }
}
const waterBars = computed(() => range(addDays(t, -6), t).map((d) => ({
  label: parseDay(d).toLocaleDateString(undefined, { weekday: 'narrow' }),
  value: data.waterByDay[d] || 0, highlight: d === t, tip: `${((data.waterByDay[d] || 0) / 1000).toFixed(2)} L`,
})));

// ---------- Workouts ----------
const TYPES = [
  { v: 'Run', e: '🏃' }, { v: 'Walk', e: '🚶' }, { v: 'Cycling', e: '🚴' }, { v: 'Strength', e: '🏋️' },
  { v: 'Yoga', e: '🧘' }, { v: 'Swim', e: '🏊' }, { v: 'HIIT', e: '⚡' }, { v: 'Sport', e: '⚽' },
];
const emojiFor = (type) => TYPES.find((x) => type?.toLowerCase().includes(x.v.toLowerCase()))?.e || '💪';
const wOpen = ref(false);
const wForm = ref({});
function openWorkout() {
  wForm.value = { type: 'Run', day: t, duration_min: 30, distance_km: '', calories: '', notes: '' };
  wOpen.value = true;
}
async function saveWorkout() {
  const f = wForm.value;
  try {
    await data.create('workouts', { ...f, duration_min: Number(f.duration_min) || 30, distance_km: f.distance_km ? Number(f.distance_km) : null, calories: f.calories ? Number(f.calories) : null });
    wOpen.value = false;
    app.toast(`${f.type} logged · +15 XP`, 'success', { icon: emojiFor(f.type) });
  } catch (e) { app.error(e); }
}
const weekMinutes = computed(() => data.workouts.filter((w) => w.day > addDays(t, -7)).reduce((s, w) => s + w.duration_min, 0));
const recent = computed(() => data.workouts.slice(0, 10));
</script>

<template>
  <div class="page">
    <header class="page-head">
      <div><div class="eyebrow">Move, hydrate, repeat</div><h1>Health</h1></div>
      <span class="spacer"></span>
      <button class="btn primary" @click="openWorkout"><Plus :size="17" /> Log workout</button>
    </header>

    <div class="grid cols-2 stagger">
      <!-- Steps -->
      <section class="card steps-card" style="--i: 0">
        <div class="card-title"><span class="icon-bubble green"><Footprints :size="17" /></span> Steps
          <span class="spacer"></span>
          <span v-if="stepSource" class="chip" :class="stepSource === 'ios' ? 'cyan' : ''"><Smartphone v-if="stepSource === 'ios'" :size="12" />{{ stepSource === 'ios' ? 'Synced from iPhone' : 'Manual' }}</span>
        </div>
        <div class="steps-main">
          <ProgressRing :value="stepsToday / stepGoal" :size="150" :stroke="14" :gradient="['#34d399', '#06b6d4']">
            <div class="col" style="gap: 0; align-items: center">
              <Footprints :size="20" class="walk" />
              <span class="big nums"><CountUp :value="stepsToday" /></span>
              <span class="tiny faint">of {{ stepGoal.toLocaleString() }}</span>
            </div>
          </ProgressRing>
          <div class="col steps-side">
            <div><div class="tiny faint">7-day average</div><div class="mid nums"><CountUp :value="stepAvg" /></div></div>
            <Transition name="fade" mode="out-in">
              <div v-if="editingSteps" key="e" class="col" style="gap: 6px">
                <select class="select sm-sel" v-model="stepDay" @change="stepInput = data.stepsByDay[stepDay] || ''">
                  <option v-for="d in range(addDays(t, -6), t).reverse()" :key="d" :value="d">{{ relDay(d) }}</option>
                </select>
                <div class="row" style="gap: 6px">
                  <input class="input" type="number" min="0" v-model="stepInput" placeholder="Steps" @keydown.enter="saveSteps" />
                  <button class="btn icon primary" @click="saveSteps($event)"><Check :size="17" /></button>
                </div>
              </div>
              <button v-else key="b" class="btn sm" @click="startEditSteps"><Pencil :size="14" /> Enter steps</button>
            </Transition>
            <router-link to="/settings#steps" class="tiny"><Smartphone :size="12" style="vertical-align: -2px" /> Sync from iPhone</router-link>
          </div>
        </div>
        <BarChart :data="stepBars" :goal="stepGoal" :height="130" color="#22c55e" goal-color="#06b6d4" />
      </section>

      <!-- Water -->
      <section class="card" style="--i: 1">
        <div class="card-title"><span class="icon-bubble blue"><Droplets :size="17" /></span> Water</div>
        <div class="water-main">
          <WaterGlass :ml="waterToday" :goal="waterGoal" :size="110">
            <div class="col" style="gap: 0; align-items: center"><span class="nums">{{ (waterToday / 1000).toFixed(1) }}L</span><span class="tiny" style="font-weight: 700; color: var(--text-2)">of {{ (waterGoal / 1000).toFixed(1) }}L</span></div>
          </WaterGlass>
          <div class="col water-side">
            <div class="water-btns">
              <button class="wbtn" @click="addWater(150, $event)"><span class="we">☕</span><span class="bold">Cup</span><span class="tiny faint">150 ml</span></button>
              <button class="wbtn" @click="addWater(250, $event)"><span class="we">🥛</span><span class="bold">Glass</span><span class="tiny faint">250 ml</span></button>
              <button class="wbtn" @click="addWater(500, $event)"><span class="we">🧴</span><span class="bold">Bottle</span><span class="tiny faint">500 ml</span></button>
            </div>
            <div class="row" style="gap: 6px">
              <input class="input" type="number" min="1" v-model="customMl" placeholder="Custom ml" @keydown.enter="addWater(customMl, $event)" />
              <button class="btn icon" @click="addWater(customMl, $event)"><Plus :size="17" /></button>
            </div>
          </div>
        </div>
        <TransitionGroup name="list" tag="div" class="water-log">
          <div v-for="w in waterLog.slice(0, 6)" :key="w.id" class="wl-row">
            <Droplets :size="13" class="drop" /> <span class="bold small">{{ w.ml }} ml</span>
            <span class="tiny faint">{{ fmtTime(w.created_at) }}</span>
            <span class="spacer"></span>
            <button class="btn icon sm ghost" @click="data.remove('water', w.id).catch(app.error)"><Trash2 :size="14" /></button>
          </div>
        </TransitionGroup>
        <BarChart :data="waterBars" :goal="waterGoal" :height="100" color="#3b82f6" goal-color="#06b6d4" :format="(v) => (v / 1000).toFixed(1) + 'L'" />
      </section>

      <!-- Workouts -->
      <section class="card span-2" style="--i: 2">
        <div class="card-title"><span class="icon-bubble pink"><Dumbbell :size="17" /></span> Exercise <span class="spacer"></span><span class="chip pink"><Flame :size="12" />{{ fmtDuration(weekMinutes) }} this week</span></div>
        <TransitionGroup name="list" tag="div" class="workouts">
          <div v-for="w in recent" :key="w.id" class="workout">
            <span class="w-emoji">{{ emojiFor(w.type) }}</span>
            <div class="w-body">
              <div class="bold">{{ w.type }} <span v-if="w.source === 'strava'" class="chip amber tiny">Strava</span></div>
              <div class="tiny faint">{{ relDay(w.day) }}<template v-if="w.notes"> · {{ w.notes }}</template></div>
            </div>
            <span class="chip">{{ fmtDuration(w.duration_min) }}</span>
            <span v-if="w.distance_km" class="chip cyan"><Route :size="12" />{{ w.distance_km }} km</span>
            <button class="btn icon sm ghost" @click="data.remove('workouts', w.id).catch(app.error)"><Trash2 :size="14" /></button>
          </div>
        </TransitionGroup>
        <div v-if="!recent.length" class="empty"><span class="emoji">🏃</span><h3>No workouts yet</h3><p class="small">Log one, or connect Strava in settings.</p></div>
      </section>
    </div>

    <Modal :open="wOpen" title="Log a workout" @close="wOpen = false">
      <div class="type-grid">
        <button v-for="ty in TYPES" :key="ty.v" class="type" :class="{ active: wForm.type === ty.v }" @click="wForm.type = ty.v"><span>{{ ty.e }}</span>{{ ty.v }}</button>
      </div>
      <div class="grid-3">
        <div class="field"><label>Date</label><input class="input" type="date" v-model="wForm.day" /></div>
        <div class="field"><label>Minutes</label><input class="input" type="number" min="1" v-model="wForm.duration_min" /></div>
        <div class="field"><label>Distance (km)</label><input class="input" type="number" min="0" step="0.1" v-model="wForm.distance_km" placeholder="—" /></div>
      </div>
      <div class="field"><label>Notes</label><input class="input" v-model="wForm.notes" placeholder="How did it feel?" /></div>
      <template #footer><button class="btn ghost" @click="wOpen = false">Cancel</button><button class="btn primary" @click="saveWorkout">Save workout</button></template>
    </Modal>
  </div>
</template>

<style scoped>
.icon-bubble.green { background: rgba(34, 197, 94, 0.13); color: var(--mint); }
.icon-bubble.blue { background: rgba(59, 130, 246, 0.13); color: var(--blue); }
.icon-bubble.pink { background: rgba(255, 107, 157, 0.14); color: var(--pink); }
.steps-main, .water-main { display: flex; align-items: center; gap: 24px; margin-bottom: 18px; flex-wrap: wrap; }
.walk { color: var(--mint); animation: step 1.4s ease-in-out infinite; }
@keyframes step { 0%, 100% { transform: translateY(0) rotate(-6deg); } 50% { transform: translateY(-3px) rotate(6deg); } }
.big { font-size: 26px; font-weight: 800; line-height: 1.1; }
.mid { font-size: 22px; font-weight: 800; }
.steps-side { gap: 12px; flex: 1; min-width: 160px; }
.sm-sel { padding: 7px 10px; font-size: 13px; }
.water-side { flex: 1; gap: 10px; min-width: 200px; }
.water-btns { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.wbtn { display: flex; flex-direction: column; align-items: center; gap: 1px; padding: 10px 4px; border-radius: 14px; border: 1.5px solid var(--border); background: var(--surface); cursor: pointer; transition: all 0.3s var(--ease-spring); font-size: 13px; }
.wbtn:hover { border-color: var(--blue); transform: translateY(-3px); box-shadow: var(--shadow-sm); }
.wbtn:active { transform: scale(0.92); }
.we { font-size: 22px; transition: transform 0.4s var(--ease-spring); }
.wbtn:hover .we { transform: scale(1.2) rotate(-10deg); }
.water-log { position: relative; display: flex; flex-direction: column; margin-bottom: 14px; }
.wl-row { display: flex; align-items: center; gap: 8px; padding: 3px 0; }
.drop { color: var(--blue); }
.workouts { position: relative; display: flex; flex-direction: column; gap: 8px; }
.workout { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 14px; background: var(--surface-2); flex-wrap: wrap; }
.w-emoji { width: 42px; height: 42px; border-radius: 14px; display: grid; place-items: center; font-size: 22px; background: var(--surface); box-shadow: var(--shadow-sm); }
.w-body { flex: 1; min-width: 120px; }
.type-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.type { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 10px 4px; border-radius: 14px; border: 1.5px solid var(--border); background: var(--surface); cursor: pointer; font-weight: 650; font-size: 12.5px; transition: all 0.3s var(--ease-spring); }
.type span { font-size: 22px; }
.type.active { border-color: var(--pink); background: rgba(255, 107, 157, 0.1); transform: scale(1.05); }
</style>
