<script setup>
import { ref, computed } from 'vue';
import { Plus, Target, CalendarDays, Pencil, Trash2, ChevronDown, Sparkles, CheckSquare } from 'lucide-vue-next';
import { useApp } from '../stores/app.js';
import { useData } from '../stores/data.js';
import { today, addDays, range, diffDays, fmtDay } from '../lib/date.js';
import ProgressRing from '../components/ProgressRing.vue';
import Modal from '../components/Modal.vue';
import Segmented from '../components/Segmented.vue';
import TaskItem from '../components/TaskItem.vue';
import TaskEditor from '../components/TaskEditor.vue';

const app = useApp();
const data = useData();
const t = today();
const COLORS = ['#7069c9', '#c2667f', '#c98a2e', '#4f9a6e', '#3f8f9c', '#c4544d', '#8a74c4', '#4a9a8c'];

const progress = (g) => {
  const tasks = data.tasks.filter((x) => x.goal_id === g.id);
  const done = tasks.filter((x) => x.done).length;
  const habits = data.habits.filter((h) => h.goal_id === g.id && !h.archived);
  const last30 = range(addDays(t, -29), t);
  const habitRate = habits.length ? habits.reduce((s, h) => s + last30.filter((d) => data.checkSet.has(`${h.id}|${d}`)).length / 30, 0) / habits.length : null;
  const taskRate = tasks.length ? done / tasks.length : null;
  const parts = [taskRate, habitRate].filter((x) => x !== null);
  return { tasks, done, habits, habitRate, taskRate, value: parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : 0 };
};

const open = ref(new Set());
const toggleOpen = (id) => { const s = new Set(open.value); s.has(id) ? s.delete(id) : s.add(id); open.value = s; };

const modalOpen = ref(false);
const form = ref({});
const editingId = ref(null);
function openNew() {
  editingId.value = null;
  form.value = { title: '', description: '', horizon: 'quarter', target_date: addDays(t, 90), color: COLORS[data.goals.length % COLORS.length] };
  modalOpen.value = true;
}
function openEdit(g) {
  editingId.value = g.id;
  form.value = { title: g.title, description: g.description || '', horizon: g.horizon, target_date: g.target_date || '', color: g.color };
  modalOpen.value = true;
}
async function save() {
  if (!form.value.title.trim()) return;
  try {
    if (editingId.value) await data.update('goals', editingId.value, form.value);
    else await data.create('goals', form.value);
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
              <div class="row wrap g-meta">
                <span v-if="g.target_date" class="chip"><CalendarDays :size="12" />{{ diffDays(g.target_date, t) >= 0 ? `${diffDays(g.target_date, t)} days left` : `Ended ${fmtDay(g.target_date)}` }}</span>
                <span class="chip"><CheckSquare :size="12" />{{ progress(g).done }}/{{ progress(g).tasks.length }} tasks</span>
                <span v-if="progress(g).habits.length" class="chip"><Sparkles :size="12" />{{ progress(g).habits.length }} habit{{ progress(g).habits.length > 1 ? 's' : '' }} · {{ Math.round((progress(g).habitRate || 0) * 100) }}%</span>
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
      <p class="small">Link tasks and habits to it and watch the progress ring fill up.</p>
      <button class="btn primary" style="margin-top: 14px" @click="openNew"><Target :size="16" /> Create a goal</button>
    </div>

    <Modal :open="modalOpen" :title="editingId ? 'Edit goal' : 'New goal'" @close="modalOpen = false">
      <div class="field"><label>Goal</label><input class="input" v-model="form.title" placeholder="e.g. Run a 10K" /></div>
      <div class="field"><label>Why it matters (optional)</label><textarea class="textarea" v-model="form.description" style="min-height: 60px"></textarea></div>
      <div class="grid-2">
        <div class="field"><label>Horizon</label><Segmented v-model="form.horizon" :options="[{ value: 'quarter', label: 'Quarter' }, { value: 'year', label: 'Year' }]" /></div>
        <div class="field"><label>Target date</label><input class="input" type="date" v-model="form.target_date" /></div>
      </div>
      <div class="field"><label>Colour</label>
        <div class="row" style="gap: 8px"><button v-for="c in COLORS" :key="c" class="swatch" :class="{ active: form.color === c }" :style="{ background: c }" @click="form.color = c"></button></div>
      </div>
      <template #footer><button v-if="editingId" class="btn icon danger trash" :title="'Delete goal'" aria-label="Delete goal" @click="removeEditing"><Trash2 :size="18" /></button><span class="spacer"></span><button class="btn ghost" @click="modalOpen = false">Cancel</button><button class="btn primary" :disabled="!form.title?.trim()" @click="save">{{ editingId ? 'Save' : 'Create goal' }}</button></template>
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
@media (max-width: 960px) { .goal-grid { grid-template-columns: 1fr; } }
@media (hover: none) { .g-actions { opacity: 1; } }
</style>
