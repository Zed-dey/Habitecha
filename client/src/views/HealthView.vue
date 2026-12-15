<script setup>
import { ref, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Footprints, Droplets, Dumbbell, Smartphone, Plus, Trash2, Pencil, Check, Flame, Route, X } from 'lucide-vue-next';
import { useApp } from '../stores/app.js';
import { useData } from '../stores/data.js';
import { today, addDays, range, parseDay, relDay, fmtTime, fmtDuration, fmtLongDate } from '../lib/date.js';
import { confettiFrom } from '../lib/confetti.js';
import { BUILT_IN_WORKOUTS, workoutTypes } from '../lib/workouts.js';
import ProgressRing from '../components/ProgressRing.vue';
import CountUp from '../components/CountUp.vue';
import BarChart from '../components/BarChart.vue';
import WaterGlass from '../components/WaterGlass.vue';
import Modal from '../components/Modal.vue';
import WaterControls from '../components/WaterControls.vue';
import WeightCard from '../components/WeightCard.vue';
import SyncStepsButton from '../components/SyncStepsButton.vue';

const app = useApp();
const data = useData();
const route = useRoute();
const router = useRouter();
const t = today();
onMounted(() => {
  data.ensure('workouts');
  if (route.query.log) {
    openWorkout(String(route.query.log));
    router.replace({ query: {} });
  }
});

// ---------- Steps ----------
const stepGoal = computed(() => app.user?.step_goal || 8000);
const stepsToday = computed(() => data.stepsByDay[t] || 0);
const todaySteps = computed(() => data.steps.find((s) => s.day === t));
const stepSource = computed(() => todaySteps.value?.source);
// A typed-in number is kept over a lower iPhone count; show what the phone said and let the user switch back.
const phoneDiffers = computed(() => {
  const r = todaySteps.value;
  return r && r.source === 'manual' && r.phone_steps != null && r.phone_steps !== r.steps ? r.phone_steps : null;
});
async function usePhoneCount() {
  try {
    await data.usePhoneSteps(t);
    app.toast('Using your iPhone\'s count', 'success', { icon: '📱' });
  } catch (e) { app.error(e); }
}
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
  tip: `${fmtLongDate(d)}: ${(data.stepsByDay[d] || 0).toLocaleString()}`,
})));
const stepAvg = computed(() => Math.round(stepBars.value.slice(-7).reduce((s, b) => s + b.value, 0) / 7));

// ---------- Water ----------
const waterGoal = computed(() => app.user?.water_goal_ml || 2000);
const waterToday = computed(() => data.waterByDay[t] || 0);
const waterLog = computed(() => data.water.filter((w) => w.day === t).sort((a, b) => b.created_at.localeCompare(a.created_at)));
const waterBars = computed(() => range(addDays(t, -6), t).map((d) => ({
  label: parseDay(d).toLocaleDateString(undefined, { weekday: 'narrow' }),
  value: data.waterByDay[d] || 0, highlight: d === t, tip: `${((data.waterByDay[d] || 0) / 1000).toFixed(2)} L`,
})));

// ---------- Workouts ----------
const TYPES = computed(() => workoutTypes(app.user));
const emojiFor = (type) => {
  const lower = type?.toLowerCase() || '';
  return (TYPES.value.find((x) => x.v.toLowerCase() === lower) || BUILT_IN_WORKOUTS.find((x) => lower.includes(x.v.toLowerCase())))?.e || '💪';
};
const wOpen = ref(false);
const wForm = ref({});
function openWorkout(type) {
  wForm.value = { type: typeof type === 'string' ? type : 'Run', day: t, duration_min: 30, distance_km: '', calories: '', notes: '' };
  adding.value = false;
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

// Custom workout types, saved on the account
const EMOJIS = ['💪', '🧗', '🥊', '🎾', '🏸', '🏀', '🏐', '⛹️', '🤾', '🧘', '🤸', '🚣', '⛷️', '🏂', '🛹', '⛸️', '🥾', '🕺', '🏇', '🤺', '🏌️', '🏓', '🥋', '🧎'];
const adding = ref(false);
const newType = ref({ name: '', emoji: '💪' });
function startCustom() {
  newType.value = { name: '', emoji: '💪' };
  adding.value = true;
}
async function addCustom() {
  const name = newType.value.name.trim();
  if (!name) return app.toast('Give your workout a name', 'error');
  const existing = TYPES.value.find((x) => x.v.toLowerCase() === name.toLowerCase());
  if (!existing) {
    try { await app.updateMe({ workout_types: [...(app.user?.workout_types || []), { name, emoji: newType.value.emoji }] }); } catch (e) { return app.error(e); }
  }
  wForm.value.type = existing?.v || name;
  adding.value = false;
}
async function removeCustom(name) {
  try {
    await app.updateMe({ workout_types: (app.user?.workout_types || []).filter((c) => c.name !== name) });
    if (wForm.value.type === name) wForm.value.type = 'Run';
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
          <span v-if="stepSource" class="chip" :class="stepSource === 'ios' ? 'cyan' : ''"><Smartphone v-if="stepSource === 'ios'" :size="12" />{{ stepSource === 'ios' ? 'Synced from iPhone' : 'Typed in' }}</span>
        </div>
        <div v-if="phoneDiffers != null" class="phone-note">
          <Smartphone :size="15" />
          <span class="spacer small">Showing the {{ stepsToday.toLocaleString() }} you typed in. Your iPhone counted <b>{{ phoneDiffers.toLocaleString() }}</b>.</span>
          <button class="btn sm" @click="usePhoneCount">Use iPhone count</button>
        </div>
        <div class="steps-main">
          <ProgressRing :value="stepsToday / stepGoal" :size="150" :stroke="14" :gradient="['var(--mint)']">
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
                  <option v-for="d in range(addDays(t, -30), t).reverse()" :key="d" :value="d">{{ fmtLongDate(d) }}</option>
                </select>
                <div class="row" style="gap: 6px">
                  <input class="input" type="number" min="0" v-model="stepInput" placeholder="Steps" @keydown.enter="saveSteps" />
                  <button class="btn icon primary" @click="saveSteps($event)"><Check :size="17" /></button>
                </div>
              </div>
              <button v-else key="b" class="btn sm" @click="startEditSteps"><Pencil :size="14" /> Enter steps</button>
            </Transition>
            <SyncStepsButton />
            <router-link v-if="!data.tokens.length" to="/settings#steps" class="tiny"><Smartphone :size="12" style="vertical-align: -2px" /> Sync from iPhone</router-link>
          </div>
        </div>
        <BarChart :data="stepBars" :goal="stepGoal" :height="130" color="var(--mint)" goal-color="var(--text-3)" />
      </section>

      <!-- Water -->
      <section class="card" style="--i: 1">
        <div class="card-title"><span class="icon-bubble water-bubble"><Droplets :size="17" /></span> Water</div>
        <div class="water-main">
          <WaterGlass :ml="waterToday" :goal="waterGoal" :size="110">
            <div class="col" style="gap: 0; align-items: center"><span class="nums">{{ (waterToday / 1000).toFixed(1) }}L</span><span class="tiny" style="font-weight: 700; color: var(--text-2)">of {{ (waterGoal / 1000).toFixed(1) }}L</span></div>
          </WaterGlass>
          <div class="col water-side">
            <WaterControls :day="t" />
            <router-link to="/settings#goals" class="tiny faint">Change glass and bottle sizes</router-link>
          </div>
        </div>
        <TransitionGroup name="list" tag="div" class="water-log">
          <div v-for="w in waterLog.slice(0, 6)" :key="w.id" class="wl-row">
            <Droplets :size="13" class="drop" /> <span class="bold small" :class="{ removed: w.ml < 0 }">{{ w.ml > 0 ? '+' : '−' }}{{ Math.abs(w.ml) }} ml</span>
            <span class="tiny faint">{{ fmtTime(w.created_at) }}</span>
            <span class="spacer"></span>
            <button class="btn icon sm ghost" @click="data.remove('water', w.id).catch(app.error)"><Trash2 :size="14" /></button>
          </div>
        </TransitionGroup>
        <BarChart :data="waterBars" :goal="waterGoal" :height="100" color="var(--water)" goal-color="var(--text-3)" :format="(v) => (v / 1000).toFixed(1) + 'L'" />
      </section>

      <!-- Weight -->
      <WeightCard class="span-2" style="--i: 2" />

      <!-- Workouts -->
      <section class="card span-2" style="--i: 3">
        <div class="card-title"><span class="icon-bubble pink"><Dumbbell :size="17" /></span> Exercise <span class="spacer"></span><span class="chip pink"><Flame :size="12" />{{ fmtDuration(weekMinutes) }} this week</span></div>
        <TransitionGroup name="list" tag="div" class="workouts">
          <div v-for="w in recent" :key="w.id" class="workout">
            <span class="w-emoji">{{ emojiFor(w.type) }}</span>
            <div class="w-body">
              <div class="bold">{{ w.type }}</div>
              <div class="tiny faint">{{ relDay(w.day) }}<template v-if="w.notes"> · {{ w.notes }}</template></div>
            </div>
            <div class="w-chips">
              <span class="chip">{{ fmtDuration(w.duration_min) }}</span>
              <span v-if="w.distance_km" class="chip cyan"><Route :size="12" />{{ w.distance_km }} km</span>
            </div>
            <button class="btn icon sm ghost" @click="data.remove('workouts', w.id).catch(app.error)"><Trash2 :size="14" /></button>
          </div>
        </TransitionGroup>
        <div v-if="!recent.length" class="empty"><span class="emoji">🏃</span><h3>No workouts yet</h3><p class="small">Tap Log workout to add one.</p></div>
      </section>
    </div>

    <Modal :open="wOpen" title="Log a workout" @close="wOpen = false">
      <div class="type-grid">
        <div v-for="ty in TYPES" :key="ty.v" class="type-wrap">
          <button class="type" :class="{ active: wForm.type === ty.v }" @click="wForm.type = ty.v"><span>{{ ty.e }}</span><b class="type-name">{{ ty.v }}</b></button>
          <button v-if="ty.custom" class="type-x" :title="`Remove ${ty.v}`" :aria-label="`Remove ${ty.v}`" @click="removeCustom(ty.v)"><X :size="11" /></button>
        </div>
        <button class="type add" :class="{ active: adding }" @click="adding ? (adding = false) : startCustom()"><span><Plus :size="20" /></span>Custom</button>
      </div>
      <div v-if="adding" class="custom-form">
        <div class="field"><label>New workout</label>
          <div class="row" style="gap: 8px">
            <input class="input" v-model="newType.name" maxlength="30" placeholder="e.g. Climbing, Boxing, Padel" @keydown.enter.prevent="addCustom" />
            <button class="btn primary" @click="addCustom">Add</button>
          </div>
        </div>
        <div class="emoji-row">
          <button v-for="em in EMOJIS" :key="em" class="em" :class="{ active: newType.emoji === em }" @click="newType.emoji = em">{{ em }}</button>
        </div>
        <div class="tiny faint">Saved to your list so you can pick it next time. Tap × on a custom one to remove it.</div>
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
.steps-main, .water-main { display: flex; align-items: center; gap: 24px; margin-bottom: 18px; flex-wrap: wrap; }
.walk { color: var(--mint); animation: step 1.4s ease-in-out infinite; }
@keyframes step { 0%, 100% { transform: translateY(0) rotate(-6deg); } 50% { transform: translateY(-3px) rotate(6deg); } }
.big { font-size: 26px; font-weight: 650; line-height: 1.1; }
.mid { font-size: 22px; font-weight: 650; }
.steps-side { gap: 12px; flex: 1; min-width: 160px; }
.sm-sel { padding: 7px 10px; font-size: 13px; }
.water-side { flex: 1; gap: 10px; min-width: 200px; }
.water-btns { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.wbtn { display: flex; flex-direction: column; align-items: center; gap: 1px; padding: 10px 4px; border-radius: 14px; border: 1.5px solid var(--border); background: var(--surface); cursor: pointer; transition: all 0.3s var(--ease-spring); font-size: 13px; }
.wbtn:hover { border-color: var(--border-strong); transform: translateY(-2px); }
.wbtn:active { transform: scale(0.92); }
.we { color: var(--text-2); margin-bottom: 2px; transition: transform 0.4s var(--ease-spring); }
.wbtn:hover .we { transform: rotate(-8deg); }
.water-log { position: relative; display: flex; flex-direction: column; margin-bottom: 14px; }
.wl-row { display: flex; align-items: center; gap: 8px; padding: 3px 0; }
.drop { color: var(--water); }
.removed { color: var(--text-3); }
.water-bubble { background: color-mix(in srgb, var(--water) 12%, var(--surface)); color: var(--water); }
.workouts { position: relative; display: flex; flex-direction: column; gap: 8px; }
.workout { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 14px; background: var(--surface-2); flex-wrap: wrap; }
.w-emoji { width: 42px; height: 42px; border-radius: 14px; display: grid; place-items: center; font-size: 20px; background: var(--surface); border: 1px solid var(--border); }
.w-body { flex: 1; min-width: 0; }
.phone-note { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 10px 12px; margin-bottom: 14px; border-radius: 12px; background: var(--surface-2); color: var(--text-2); }
.phone-note .spacer { min-width: 180px; }
.w-chips { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
.workout { flex-wrap: nowrap !important; }
.type-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.type { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 10px 4px; border-radius: 14px; border: 1.5px solid var(--border); background: var(--surface); cursor: pointer; font-weight: 650; font-size: 12.5px; transition: all 0.3s var(--ease-spring); }
.type span { font-size: 22px; height: 28px; display: grid; place-items: center; }
.type-wrap { position: relative; display: grid; }
.type-name { font-weight: 650; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.type.add { border-style: dashed; color: var(--text-2); }
.type-x { position: absolute; top: -6px; right: -6px; width: 20px; height: 20px; border-radius: 50%; border: 1px solid var(--border); background: var(--surface); color: var(--text-2); display: grid; place-items: center; cursor: pointer; padding: 0; }
.type-x:hover { color: var(--red); border-color: var(--red); }
.custom-form { display: flex; flex-direction: column; gap: 10px; margin-top: 12px; padding: 12px; border-radius: 14px; background: var(--surface-2); }
.custom-form .field { margin: 0; }
.custom-form .input { flex: 1; }
.emoji-row { display: flex; flex-wrap: wrap; gap: 4px; }
.em { width: 36px; height: 36px; border-radius: 10px; border: 1.5px solid transparent; background: var(--surface); font-size: 18px; cursor: pointer; padding: 0; }
.em.active { border-color: var(--text); }
.type.active { border-color: var(--text); background: var(--surface-2); }
</style>
