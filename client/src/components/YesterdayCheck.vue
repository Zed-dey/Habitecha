<script setup>
// Once a day, on the first open: anything due yesterday that wasn't ticked, so it
// can be ticked off now (counted as done yesterday) instead of costing XP.
import { ref, computed, watch } from 'vue';
import Modal from './Modal.vue';
import CheckBox from './CheckBox.vue';
import { useApp } from '../stores/app.js';
import { useData } from '../stores/data.js';
import { api } from '../lib/api.js';
import { today, addDays, parseDay, weekStart } from '../lib/date.js';
import { weekCount, weekStartOf, weekdayOf } from '../lib/streak.js';

const app = useApp();
const data = useData();
const open = ref(false);
const day = ref('');
const tasks = ref([]); // snapshot of what was missed, so ticked items stay in the list
const habits = ref([]);
const busy = ref(new Set());

const storageKey = () => `habitecha.yesterdayCheck.${app.user?.id}`;

/** Habits that wanted a check-in on `y` and didn't get one. */
function missedHabits(y) {
  const t = today();
  const ws = weekStart.value;
  return data.activeHabits.filter((h) => {
    if (h.active_from && h.active_from > y) return false;
    const set = new Set(data.checksByHabit[h.id] || []);
    if (set.has(y)) return false;
    const target = h.days?.length || h.per_week || 7;
    if (h.days?.length) return h.days.includes(weekdayOf(y)) && weekCount(set, y, ws) < target;
    if (target >= 7) return true;
    // "N times a week": only worth asking about when that week ended yesterday and fell short.
    return weekStartOf(t, ws) === t && weekCount(set, y, ws) < target;
  });
}

function check() {
  if (!app.user || localStorage.getItem(storageKey()) === today()) return;
  const y = addDays(today(), -1);
  const t = data.tasks.filter((x) => !x.done && x.due_date === y);
  const h = missedHabits(y);
  localStorage.setItem(storageKey(), today());
  if (!t.length && !h.length) return;
  day.value = y;
  tasks.value = t.map((x) => x.id);
  habits.value = h.map((x) => x.id);
  open.value = true;
}

watch(
  () => [app.user?.id, data.loaded.tasks, data.loaded.habits, data.loaded.checks],
  ([id, a, b, c]) => { if (id && a && b && c) check(); },
  { immediate: true },
);

const taskRows = computed(() => tasks.value.map((id) => data.taskMap[id]).filter(Boolean));
const habitRows = computed(() => habits.value.map((id) => data.habitMap[id]).filter(Boolean));
const dayLabel = computed(() => (day.value ? parseDay(day.value).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }) : ''));
const ticked = computed(() => taskRows.value.filter((x) => x.done).length + habitRows.value.filter((h) => data.checkSet.has(`${h.id}|${day.value}`)).length);
const total = computed(() => taskRows.value.length + habitRows.value.length);

async function guard(id, fn) {
  if (busy.value.has(id)) return;
  busy.value = new Set([...busy.value, id]);
  try { await fn(); } catch (e) { app.error(e); }
  busy.value = new Set([...busy.value].filter((x) => x !== id));
}
const toggleTask = (task) => guard(task.id, async () => {
  if (task.done) return data.update('tasks', task.id, { done: false });
  const row = await api.post(`/tasks/${task.id}/done-on`, { day: day.value });
  const i = data.tasks.findIndex((x) => x.id === task.id);
  if (i >= 0) data.tasks[i] = row;
});
const toggleHabit = (h) => guard(h.id, () => data.toggleHabit(h.id, day.value));

function close() {
  open.value = false;
  app.loadStats().catch(() => {});
  if (ticked.value) app.toast(`Ticked off ${ticked.value} from yesterday. No penalty for those.`, 'success', { icon: '👍' });
}
</script>

<template>
  <Modal :open="open" title="Anything you forgot yesterday?" @close="close">
    <p class="small muted">These were due on {{ dayLabel }} and didn't get ticked. Tick what you actually did. Anything left unticked counts as missed: −15 XP per task, −10 XP per habit.</p>
    <div v-if="habitRows.length" class="yc-group">
      <div class="yc-label">Habits</div>
      <div v-for="h in habitRows" :key="h.id" class="yc-row" :class="{ on: data.checkSet.has(`${h.id}|${day}`) }" @click="toggleHabit(h)">
        <CheckBox :checked="data.checkSet.has(`${h.id}|${day}`)" :color="h.color" @toggle="toggleHabit(h)" />
        <span class="yc-icon">{{ h.icon }}</span>
        <span class="yc-title">{{ h.title }}</span>
      </div>
    </div>
    <div v-if="taskRows.length" class="yc-group">
      <div class="yc-label">Tasks</div>
      <div v-for="task in taskRows" :key="task.id" class="yc-row" :class="{ on: task.done }" @click="toggleTask(task)">
        <CheckBox :checked="task.done" @toggle="toggleTask(task)" />
        <span class="yc-title">{{ task.title }}</span>
      </div>
    </div>
    <template #footer>
      <span class="small faint spacer">{{ ticked }}/{{ total }} ticked</span>
      <button class="btn primary" @click="close">Done</button>
    </template>
  </Modal>
</template>

<style scoped>
.yc-group { display: flex; flex-direction: column; gap: 6px; }
.yc-label { font-size: 12px; font-weight: 650; color: var(--text-3); text-transform: uppercase; letter-spacing: 0.04em; }
.yc-row { display: flex; align-items: center; gap: 12px; padding: 12px; border-radius: 12px; border: 1px solid var(--border); background: var(--surface); cursor: pointer; transition: opacity 0.25s, border-color 0.2s; }
.yc-row:hover { border-color: var(--border-strong); }
.yc-row.on .yc-title { color: var(--text-3); text-decoration: line-through; }
.yc-icon { font-size: 18px; }
.yc-title { font-weight: 600; flex: 1; min-width: 0; }
</style>
