<script setup>
import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { Plus, Target, CalendarDays, Pencil, Trash2, ChevronDown, Sparkles, CheckSquare, TrendingUp, Trophy, Scale, Dumbbell, Hash, ListChecks } from 'lucide-vue-next';
import { useApp } from '../stores/app.js';
import { useData } from '../stores/data.js';
import { today, addDays, range, diffDays, fmtDay } from '../lib/date.js';
import ProgressRing from '../components/ProgressRing.vue';
import Modal from '../components/Modal.vue';
import Segmented from '../components/Segmented.vue';
import TaskItem from '../components/TaskItem.vue';
import TaskEditor from '../components/TaskEditor.vue';
import LineChart from '../components/LineChart.vue';
import { api } from '../lib/api.js';
import { confettiFrom } from '../lib/confetti.js';
import { toDisplayWeight, fromDisplayWeight, weightUnit } from '../lib/body.js';
import { workoutTypes } from '../lib/workouts.js';

const app = useApp();
const data = useData();
const t = today();
const router = useRouter();
onMounted(() => data.ensure('weights'));
const units = computed(() => app.user?.units || 'metric');
const COLORS = ['#7069c9', '#c2667f', '#c98a2e', '#4f9a6e', '#3f8f9c', '#c4544d', '#8a74c4', '#4a9a8c'];

const MEASURES = [
  { value: 'tasks', label: 'Tasks', icon: ListChecks, hint: 'The ring fills as you finish linked tasks and keep linked habits.' },
  { value: 'number', label: 'Number', icon: Hash, hint: 'Pick a number to reach (km, reps, pages, savings…) and update it now and then.' },
  { value: 'weight', label: 'Weight', icon: Scale, hint: 'Uses the weights you log on the Health page. Works for losing or gaining.' },
  { value: 'workout', label: 'Workout', icon: Dumbbell, hint: 'Uses your longest logged distance for one workout type, e.g. your longest run.' },
];
const round1 = (v) => Math.round(v * 10) / 10;
const fmtNum = (v) => (v == null ? '—' : round1(v).toLocaleString());

/** Start, current and target in the units the user sees, plus how far along it is. */
function measured(g) {
  if (!g.measure || g.measure === 'tasks') return null;
  const conv = g.measure === 'weight' ? (v) => (v == null ? null : toDisplayWeight(Number(v), units.value)) : (v) => (v == null ? null : Number(v));
  const unit = g.measure === 'weight' ? weightUnit(units.value) : g.measure === 'workout' ? 'km' : g.unit || '';
  const start = conv(g.start_value) ?? 0;
  const target = conv(g.target_value);
  const current = conv(g.current);
  const now = current ?? start;
  let value = 0;
  if (target != null) {
    if (target === start) value = now === target ? 1 : 0;
    else value = Math.min(1, Math.max(0, (now - start) / (target - start)));
  }
  const left = target == null ? null : Math.abs(target - now);
  return { start, target, current, now, unit, value, done: target != null && value >= 1, left, down: target != null && target < start };
}

const progress = (g) => {
  const tasks = data.tasks.filter((x) => x.goal_id === g.id);
  const done = tasks.filter((x) => x.done).length;
  const habits = data.habits.filter((h) => h.goal_id === g.id && !h.archived);
  const last30 = range(addDays(t, -29), t);
  const habitRate = habits.length ? habits.reduce((s, h) => s + last30.filter((d) => data.checkSet.has(`${h.id}|${d}`)).length / 30, 0) / habits.length : null;
  const taskRate = tasks.length ? done / tasks.length : null;
  const parts = [taskRate, habitRate].filter((x) => x !== null);
  const m = measured(g);
  return { tasks, done, habits, habitRate, taskRate, m, value: m ? m.value : parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : 0 };
};

const sourceText = (g) => {
  if (g.measure === 'weight') return 'From your logged weight';
  if (g.measure === 'workout') return `Longest ${g.workout_type || 'workout'} since ${fmtDay(g.started_on)}`;
  return null;
};

// ---------- Update a measured goal ----------
const upOpen = ref(false);
const upGoal = ref(null);
const upForm = ref({ value: '', day: t });
function openUpdate(g) {
  if (g.measure === 'workout') return router.push({ path: '/health', query: { log: g.workout_type || 'Run' } });
  upGoal.value = g;
  const m = measured(g);
  upForm.value = { value: m.current != null ? round1(m.current) : '', day: t };
  upOpen.value = true;
}
const upEntries = computed(() => {
  const g = upGoal.value && data.goals.find((x) => x.id === upGoal.value.id);
  if (!g) return [];
  if (g.measure === 'number') return (g.entries || []).map((e) => ({ id: e.id, day: e.day, value: Number(e.value) }));
  return data.weights.filter((w) => w.day >= addDays(g.started_on || t, -30)).map((w) => ({ day: w.day, value: round1(toDisplayWeight(w.kg, units.value)) }));
});
async function saveUpdate(e) {
  const g = upGoal.value;
  const v = Number(String(upForm.value.value).replace(',', '.'));
  if (!Number.isFinite(v)) return app.toast('Enter a number', 'error');
  const before = measured(g).done;
  const el = e?.currentTarget;
  try {
    if (g.measure === 'weight') await data.setWeight(upForm.value.day, fromDisplayWeight(v, units.value));
    else {
      await api.post('/goal-entries', { goal_id: g.id, day: upForm.value.day, value: v });
    }
    await data.load('goals');
    const now = data.goals.find((x) => x.id === g.id);
    if (now && !before && measured(now).done) {
      confettiFrom(el, { count: 90 });
      app.toast(`Goal reached: ${g.title}`, 'success', { icon: '🏆' });
    } else app.toast('Progress saved', 'success', { icon: '📈' });
    upOpen.value = false;
  } catch (err) { app.error(err); }
}
async function removeEntry(en) {
  try {
    if (upGoal.value.measure === 'weight') await data.removeWeight(en.day);
    else { await api.del(`/goal-entries/${en.id}`); await data.load('goals'); }
  } catch (e) { app.error(e); }
}

const open = ref(new Set());
const toggleOpen = (id) => { const s = new Set(open.value); s.has(id) ? s.delete(id) : s.add(id); open.value = s; };

const modalOpen = ref(false);
const form = ref({});
const editingId = ref(null);
function latestWeight() {
  const w = data.weights[data.weights.length - 1];
  return w ? round1(toDisplayWeight(w.kg, units.value)) : '';
}
function openNew() {
  editingId.value = null;
  form.value = {
    title: '', description: '', horizon: 'quarter', target_date: addDays(t, 90), color: COLORS[data.goals.length % COLORS.length],
    measure: 'tasks', unit: '', start_value: '', target_value: '', workout_type: 'Run', started_on: t,
  };
  modalOpen.value = true;
}
function openEdit(g) {
  editingId.value = g.id;
  const w = g.measure === 'weight';
  const show = (v) => (v == null ? '' : w ? round1(toDisplayWeight(Number(v), units.value)) : Number(v));
  form.value = {
    title: g.title, description: g.description || '', horizon: g.horizon, target_date: g.target_date || '', color: g.color,
    measure: g.measure || 'tasks', unit: g.unit || '', start_value: show(g.start_value), target_value: show(g.target_value),
    workout_type: g.workout_type || 'Run', started_on: g.started_on || t,
  };
  modalOpen.value = true;
}
// Fill in a sensible starting point when switching what the goal measures.
function setMeasure(m) {
  const f = form.value;
  f.measure = m;
  if (m === 'weight' && f.start_value === '') f.start_value = latestWeight();
  if (m === 'number' && f.start_value === '') f.start_value = 0;
  if (m === 'workout' && f.start_value === '') f.start_value = 0;
}
const formUnit = computed(() => (form.value.measure === 'weight' ? weightUnit(units.value) : form.value.measure === 'workout' ? 'km' : form.value.unit || ''));
const allWorkoutTypes = computed(() => workoutTypes(app.user));
const formError = computed(() => {
  const f = form.value;
  if (!f.title?.trim()) return 'Give the goal a name';
  if (f.measure === 'tasks') return null;
  if (f.target_value === '' || !Number.isFinite(Number(String(f.target_value).replace(',', '.')))) return 'Set a target number';
  if (f.start_value !== '' && !Number.isFinite(Number(String(f.start_value).replace(',', '.')))) return 'The starting number must be a number';
  if (f.measure === 'workout' && !f.workout_type) return 'Pick a workout';
  return null;
});
async function save() {
  if (formError.value) return app.toast(formError.value, 'error');
  const f = form.value;
  const num = (v) => (v === '' || v == null ? null : Number(String(v).replace(',', '.')));
  const w = f.measure === 'weight';
  const body = {
    title: f.title.trim(), description: f.description, horizon: f.horizon, target_date: f.target_date, color: f.color, measure: f.measure,
    unit: f.measure === 'number' ? f.unit : null,
    start_value: f.measure === 'tasks' ? null : w && num(f.start_value) != null ? fromDisplayWeight(num(f.start_value), units.value) : num(f.start_value),
    target_value: f.measure === 'tasks' ? null : w ? fromDisplayWeight(num(f.target_value), units.value) : num(f.target_value),
    workout_type: f.measure === 'workout' ? f.workout_type : null,
    started_on: f.started_on || t,
  };
  try {
    if (editingId.value) await data.update('goals', editingId.value, body);
    else await data.create('goals', body);
    modalOpen.value = false;
  } catch (e) { app.error(e); }
}
async function remove(g) {
  if (!confirm(`Delete goal “${g.title}”? Linked tasks and habits are kept.`)) return false;
  try { await data.remove('goals', g.id); return true; } catch (e) { app.error(e); return false; }
}
async function removeEditing() {
  const g = data.goals.find((x) => x.id === editingId.value);
  if (g && (await remove(g))) modalOpen.value = false;
}

const taskEditorOpen = ref(false);
const editingTask = ref(null);
const editTask = (task) => { editingTask.value = task; taskEditorOpen.value = true; };
function addTaskTo(g) { editingTask.value = { goal_id: g.id }; taskEditorOpen.value = true; }

const byHorizon = computed(() => [
  { key: 'quarter', label: 'This quarter', items: data.goals.filter((g) => g.horizon === 'quarter') },
  { key: 'year', label: 'This year', items: data.goals.filter((g) => g.horizon === 'year') },
].filter((s) => s.items.length));
</script>

<template>
  <div class="page">
    <header class="page-head">
      <div><div class="eyebrow">Where it all rolls up</div><h1>Goals</h1></div>
      <span class="spacer"></span>
      <button class="btn primary" @click="openNew"><Plus :size="17" /> New goal</button>
    </header>

    <section v-for="s in byHorizon" :key="s.key" class="horizon">
      <h3 class="h-label">{{ s.label }}</h3>
      <TransitionGroup name="list" tag="div" class="goal-grid">
        <article v-for="g in s.items" :key="g.id" class="card goal hover" :style="{ '--c': g.color }">
          <div class="goal-glow"></div>
          <div class="g-top">
            <ProgressRing :value="progress(g).value" :size="84" :stroke="9" :gradient="[g.color, g.color]">
              <span class="pct nums">{{ Math.round(progress(g).value * 100) }}%</span>
            </ProgressRing>
            <div class="g-info">
              <h2>{{ g.title }}</h2>
              <p v-if="g.description" class="small muted">{{ g.description }}</p>
              <div v-if="progress(g).m" class="g-measure">
                <span class="g-now nums">{{ fmtNum(progress(g).m.now) }}</span>
                <span class="muted nums"> / {{ fmtNum(progress(g).m.target) }} {{ progress(g).m.unit }}</span>
                <div class="tiny faint">
                  <template v-if="progress(g).m.done">Reached 🎉</template>
                  <template v-else-if="g.measure === 'workout' && progress(g).m.current == null">No {{ g.workout_type }} logged with a distance yet</template>
                  <template v-else>{{ fmtNum(progress(g).m.left) }} {{ progress(g).m.unit }} to go · started at {{ fmtNum(progress(g).m.start) }}</template>
                </div>
              </div>
              <div class="row wrap g-meta">
                <span v-if="progress(g).m?.done" class="chip mint"><Trophy :size="12" />Achieved</span>
                <span v-if="g.target_date" class="chip"><CalendarDays :size="12" />{{ diffDays(g.target_date, t) >= 0 ? `${diffDays(g.target_date, t)} days left` : `Ended ${fmtDay(g.target_date)}` }}</span>
                <span v-if="!progress(g).m || progress(g).tasks.length" class="chip"><CheckSquare :size="12" />{{ progress(g).done }}/{{ progress(g).tasks.length }} tasks</span>
                <span v-if="progress(g).habits.length" class="chip"><Sparkles :size="12" />{{ progress(g).habits.length }} habit{{ progress(g).habits.length > 1 ? 's' : '' }} · {{ Math.round((progress(g).habitRate || 0) * 100) }}%</span>
                <span v-if="sourceText(g)" class="chip"><TrendingUp :size="12" />{{ sourceText(g) }}</span>
              </div>
            </div>
            <div class="g-actions">
              <button class="btn icon sm ghost" @click="openEdit(g)"><Pencil :size="15" /></button>
              <button class="btn icon sm ghost danger" @click="remove(g)"><Trash2 :size="15" /></button>
            </div>
          </div>
          <div class="g-foot row">
            <button class="btn sm ghost" @click="toggleOpen(g.id)"><ChevronDown :size="15" class="chev" :class="{ open: open.has(g.id) }" /> {{ open.has(g.id) ? 'Hide' : 'Show' }} tasks</button>
            <span class="spacer"></span>
            <button v-if="progress(g).m" class="btn sm primary" @click="openUpdate(g)"><TrendingUp :size="14" /> {{ g.measure === 'weight' ? 'Log weight' : g.measure === 'workout' ? `Log ${g.workout_type}` : 'Update' }}</button>
            <button class="btn sm soft" @click="addTaskTo(g)"><Plus :size="14" /> Task</button>
          </div>
          <Transition name="collapse">
            <div v-if="open.has(g.id)">
              <div style="overflow: hidden">
                <TransitionGroup name="list" tag="div" class="col g-tasks">
                  <TaskItem v-for="task in progress(g).tasks.filter((x) => !x.done).concat(progress(g).tasks.filter((x) => x.done).slice(0, 5))" :key="task.id" :task="task" compact @edit="editTask" />
                </TransitionGroup>
                <p v-if="!progress(g).tasks.length" class="small faint" style="padding: 8px 2px">No tasks linked yet.</p>
              </div>
            </div>
          </Transition>
        </article>
      </TransitionGroup>
    </section>

    <div v-if="!data.goals.length" class="empty card">
      <span class="emoji">🎯</span>
      <h3>Set a goal worth chasing</h3>
      <p class="small">Track it with tasks and habits, or with a number like a distance or your weight.</p>
      <button class="btn primary" style="margin-top: 14px" @click="openNew"><Target :size="16" /> Create a goal</button>
    </div>

    <Modal :open="modalOpen" :title="editingId ? 'Edit goal' : 'New goal'" @close="modalOpen = false">
      <div class="field"><label>Goal</label><input class="input" v-model="form.title" placeholder="e.g. Run a 10K" /></div>
      <div class="field"><label>Why it matters (optional)</label><textarea class="textarea" v-model="form.description" style="min-height: 60px"></textarea></div>
      <div class="field"><label>Measure progress by</label>
        <div class="measure-grid">
          <button v-for="m in MEASURES" :key="m.value" class="measure" :class="{ active: form.measure === m.value }" @click="setMeasure(m.value)"><component :is="m.icon" :size="18" />{{ m.label }}</button>
        </div>
        <div class="tiny faint" style="margin-top: 6px">{{ MEASURES.find((m) => m.value === form.measure)?.hint }}</div>
      </div>
      <div v-if="form.measure === 'workout'" class="grid-2">
        <div class="field"><label>Workout</label>
          <select class="select" v-model="form.workout_type"><option v-for="w in allWorkoutTypes" :key="w.v" :value="w.v">{{ w.e }} {{ w.v }}</option></select>
        </div>
        <div class="field"><label>Count workouts from</label><input class="input" type="date" v-model="form.started_on" /></div>
      </div>
      <div v-if="form.measure !== 'tasks'" class="grid-3">
        <div class="field"><label>{{ form.measure === 'weight' ? 'Weight now' : form.measure === 'workout' ? 'Longest so far' : 'Starting at' }}</label>
          <div class="unit-input"><input class="input" inputmode="decimal" v-model="form.start_value" placeholder="0" /><span v-if="formUnit" class="u">{{ formUnit }}</span></div>
        </div>
        <div class="field"><label>Target</label>
          <div class="unit-input"><input class="input" inputmode="decimal" v-model="form.target_value" :placeholder="form.measure === 'weight' ? '75' : form.measure === 'workout' ? '10' : '100'" /><span v-if="formUnit" class="u">{{ formUnit }}</span></div>
        </div>
        <div v-if="form.measure === 'number'" class="field"><label>Unit</label><input class="input" v-model="form.unit" maxlength="20" placeholder="km, reps…" /></div>
      </div>
      <div class="grid-2">
        <div class="field"><label>Horizon</label><Segmented v-model="form.horizon" :options="[{ value: 'quarter', label: 'Quarter' }, { value: 'year', label: 'Year' }]" /></div>
        <div class="field"><label>Target date</label><input class="input" type="date" v-model="form.target_date" /></div>
      </div>
      <div class="field"><label>Colour</label>
        <div class="row" style="gap: 8px"><button v-for="c in COLORS" :key="c" class="swatch" :class="{ active: form.color === c }" :style="{ background: c }" @click="form.color = c"></button></div>
      </div>
      <template #footer><button v-if="editingId" class="btn icon danger trash" :title="'Delete goal'" aria-label="Delete goal" @click="removeEditing"><Trash2 :size="18" /></button><span class="spacer"></span><button class="btn ghost" @click="modalOpen = false">Cancel</button><button class="btn primary" :disabled="!!formError" :title="formError || ''" @click="save">{{ editingId ? 'Save' : 'Create goal' }}</button></template>
    </Modal>
    <Modal :open="upOpen" :title="upGoal ? (upGoal.measure === 'weight' ? 'Log weight' : `Update: ${upGoal.title}`) : ''" @close="upOpen = false">
      <template v-if="upGoal">
        <div class="grid-2">
          <div class="field"><label>{{ upGoal.measure === 'weight' ? 'Weight' : 'Where you are now' }}</label>
            <div class="unit-input"><input class="input" inputmode="decimal" v-model="upForm.value" autofocus @keydown.enter="saveUpdate" /><span class="u">{{ measured(upGoal).unit }}</span></div>
          </div>
          <div class="field"><label>Date</label><input class="input" type="date" v-model="upForm.day" :max="t" /></div>
        </div>
        <p class="tiny faint">Target {{ fmtNum(measured(upGoal).target) }} {{ measured(upGoal).unit }}, started at {{ fmtNum(measured(upGoal).start) }}.</p>
        <div v-if="upEntries.length >= 2" class="up-chart">
          <LineChart :key="upEntries.length" :labels="upEntries.map((e) => fmtDay(e.day))" :zero="false" dots :height="130"
            :series="[{ label: upGoal.title, color: upGoal.color, values: upEntries.map((e) => e.value) }]" :format="(v) => `${fmtNum(v)} ${measured(upGoal).unit}`" />
        </div>
        <div v-if="upEntries.length" class="up-list">
          <div v-for="en in upEntries.slice().reverse().slice(0, 8)" :key="en.id || en.day" class="row up-row">
            <span class="small">{{ fmtDay(en.day) }}</span><span class="spacer"></span>
            <span class="small bold nums">{{ fmtNum(en.value) }} {{ measured(upGoal).unit }}</span>
            <button class="btn icon sm ghost" aria-label="Delete entry" @click="removeEntry(en)"><Trash2 :size="14" /></button>
          </div>
        </div>
      </template>
      <template #footer><span class="spacer"></span><button class="btn ghost" @click="upOpen = false">Cancel</button><button class="btn primary" @click="saveUpdate">Save</button></template>
    </Modal>
    <TaskEditor :open="taskEditorOpen" :task="editingTask" @close="taskEditorOpen = false" />
  </div>
</template>

<style scoped>
.horizon { margin-bottom: 28px; }
.h-label { color: var(--text-2); margin-bottom: 12px; }
.goal-grid { position: relative; display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px; }
.goal { position: relative; overflow: hidden; }
.goal-glow { position: absolute; top: -60px; right: -60px; width: 180px; height: 180px; border-radius: 50%; background: var(--c); opacity: 0.12; filter: blur(30px); transition: transform 0.6s var(--ease-out), opacity 0.4s; pointer-events: none; }
.goal:hover .goal-glow { transform: scale(1.4); opacity: 0.2; }
.g-top { position: relative; display: flex; gap: 16px; align-items: flex-start; }
.pct { font-weight: 650; font-size: 17px; color: var(--c); }
.g-info { flex: 1; min-width: 0; }
.g-info h2 { font-size: 18px; }
.g-info p { margin-top: 4px; }
.g-meta { gap: 6px; margin-top: 10px; }
.g-actions { display: flex; gap: 2px; opacity: 0; transition: opacity 0.2s; }
.goal:hover .g-actions { opacity: 1; }
.g-foot { margin-top: 14px; border-top: 1px solid var(--border); padding-top: 10px; }
.chev { transition: transform 0.35s var(--ease-spring); }
.chev.open { transform: rotate(180deg); }
.g-tasks { position: relative; gap: 6px; padding-top: 10px; }
.swatch { width: 30px; height: 30px; border-radius: 50%; border: 3px solid var(--surface); box-shadow: 0 0 0 1px var(--border); cursor: pointer; transition: transform 0.3s var(--ease-spring); }
.swatch.active { transform: scale(1.2); box-shadow: 0 0 0 2px var(--text); }
/* Measured goals */
.g-measure { margin-top: 8px; }
.g-now { font-size: 22px; font-weight: 650; color: var(--c); }
.measure-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.measure { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 10px 4px; border-radius: 14px; border: 1.5px solid var(--border); background: var(--surface); cursor: pointer; font-weight: 650; font-size: 12.5px; color: var(--text-2); transition: all 0.25s var(--ease-spring); }
.measure.active { border-color: var(--text); background: var(--surface-2); color: var(--text); }
.unit-input { position: relative; }
.unit-input .input { padding-right: 44px; }
.unit-input .u { position: absolute; right: 12px; top: 50%; transform: translateY(-50%); font-size: 13px; color: var(--text-3); pointer-events: none; }
.up-chart { margin: 12px 0 6px; }
.up-list { margin-top: 8px; border-top: 1px solid var(--border); padding-top: 6px; }
.up-row { gap: 8px; padding: 2px 0; }
@media (max-width: 960px) { .goal-grid { grid-template-columns: 1fr; } }
@media (hover: none) { .g-actions { opacity: 1; } }
</style>
