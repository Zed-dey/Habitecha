<script setup>
import { ref, computed } from 'vue';
import { Plus, Search, CalendarDays, Clock, Hourglass, Flame } from 'lucide-vue-next';
import { useApp } from '../stores/app.js';
import { useData } from '../stores/data.js';
import { today, addDays, relDay, fmtDuration } from '../lib/date.js';
import { parseTask } from '../lib/nlp.js';
import TaskItem from '../components/TaskItem.vue';
import TaskEditor from '../components/TaskEditor.vue';
import Segmented from '../components/Segmented.vue';

const app = useApp();
const data = useData();
const t = today();
const view = ref('active');
const q = ref('');
const goalFilter = ref('');
const text = ref('');
const parsed = computed(() => parseTask(text.value));
const editing = ref(null);
const editorOpen = ref(false);
const edit = (task) => { editing.value = task; editorOpen.value = true; };

async function add() {
  if (!parsed.value.title) return;
  try {
    await data.create('tasks', { ...parsed.value, goal_id: goalFilter.value || null });
    text.value = '';
  } catch (e) { app.error(e); }
}

const filtered = computed(() => {
  const s = q.value.trim().toLowerCase();
  return data.tasks.filter((x) => (!s || x.title.toLowerCase().includes(s) || (x.notes || '').toLowerCase().includes(s)) && (!goalFilter.value || x.goal_id === goalFilter.value));
});

const groups = computed(() => {
  if (view.value === 'done') {
    const done = filtered.value.filter((x) => x.done).sort((a, b) => (b.done_at || '').localeCompare(a.done_at || ''));
    return [{ key: 'done', label: 'Completed', items: done.slice(0, 200) }];
  }
  const open = filtered.value.filter((x) => !x.done);
  const g = [
    { key: 'overdue', label: 'Overdue', tone: 'red', items: open.filter((x) => x.due_date && x.due_date < t) },
    { key: 'today', label: 'Today', tone: 'amber', items: open.filter((x) => x.due_date === t || (x.top3_date === t && (!x.due_date || x.due_date > t))) },
    { key: 'week', label: 'Next 7 days', tone: 'violet', items: open.filter((x) => x.due_date > t && x.due_date <= addDays(t, 7) && x.top3_date !== t) },
    { key: 'later', label: 'Later', tone: 'cyan', items: open.filter((x) => x.due_date > addDays(t, 7) && x.top3_date !== t) },
    { key: 'someday', label: 'No date', tone: '', items: open.filter((x) => !x.due_date && x.top3_date !== t) },
  ];
  return view.value === 'today' ? g.slice(0, 2) : g.filter((x) => x.items.length);
});
const openCount = computed(() => data.tasks.filter((x) => !x.done).length);
const doneToday = computed(() => data.tasks.filter((x) => x.done && x.done_at && new Date(x.done_at).toDateString() === new Date().toDateString()).length);
</script>

<template>
  <div class="page">
    <header class="page-head">
      <div>
        <div class="eyebrow">{{ openCount }} open · {{ doneToday }} done today</div>
        <h1>Tasks</h1>
      </div>
      <span class="spacer"></span>
      <Segmented v-model="view" :options="[{ value: 'today', label: 'Today' }, { value: 'active', label: 'All open' }, { value: 'done', label: 'Done' }]" />
    </header>

    <div class="card add-card">
      <div class="row">
        <Plus :size="20" class="faint" />
        <input class="add-input" v-model="text" placeholder="Add a task… try “write report friday 2pm 45m !!”" @keydown.enter="add" />
        <button class="btn primary sm" :disabled="!parsed.title" @click="add">Add</button>
      </div>
      <Transition name="collapse">
        <div v-if="text && (parsed.due_date || parsed.estimate_min || parsed.priority || parsed.subtasks)">
          <div class="chips row wrap">
            <span v-if="parsed.due_date" class="chip cyan"><CalendarDays :size="12" />{{ relDay(parsed.due_date) }}</span>
            <span v-if="parsed.due_time" class="chip cyan"><Clock :size="12" />{{ parsed.due_time }}</span>
            <span v-if="parsed.estimate_min" class="chip amber"><Hourglass :size="12" />{{ fmtDuration(parsed.estimate_min) }}</span>
            <span v-if="parsed.priority" class="chip pink"><Flame :size="12" />Priority {{ parsed.priority }}</span>
              <span v-if="parsed.subtasks?.length" key="s" class="chip">{{ parsed.subtasks.length }} item{{ parsed.subtasks.length > 1 ? 's' : '' }}: {{ parsed.subtasks.map((x) => x.title).join(', ') }}</span>
          </div>
        </div>
      </Transition>
    </div>

    <div class="row filters wrap">
      <div class="search"><Search :size="16" /><input v-model="q" placeholder="Search tasks" /></div>
      <button class="goal-chip" :class="{ active: !goalFilter }" @click="goalFilter = ''">All goals</button>
      <button v-for="g in data.goals" :key="g.id" class="goal-chip" :class="{ active: goalFilter === g.id }" :style="{ '--g': g.color }" @click="goalFilter = goalFilter === g.id ? '' : g.id">
        <span class="gdot"></span>{{ g.title }}
      </button>
    </div>

    <TransitionGroup name="section" tag="div" class="sections">
      <section v-for="g in groups" :key="g.key" class="section">
        <div class="sec-head">
          <span class="sec-label" :class="g.tone">{{ g.label }}</span>
          <span class="count">{{ g.items.length }}</span>
        </div>
        <TransitionGroup name="list" tag="div" class="col list">
          <TaskItem v-for="task in g.items" :key="task.id" :task="task" @edit="edit" />
        </TransitionGroup>
        <p v-if="!g.items.length" class="small faint pad">Nothing here.</p>
      </section>
    </TransitionGroup>

    <div v-if="!groups.length || groups.every((g) => !g.items.length)" class="empty card">
      <span class="emoji">{{ view === 'done' ? '📭' : '🌈' }}</span>
      <h3>{{ q ? 'No matches' : view === 'done' ? 'Nothing completed yet' : 'All clear' }}</h3>
      <p class="small">{{ view === 'done' ? 'Finished tasks will collect here.' : 'Add a task above or press ⌘K anywhere.' }}</p>
    </div>

    <TaskEditor :open="editorOpen" :task="editing" @close="editorOpen = false" />
  </div>
</template>

<style scoped>
.add-card { padding: 12px 14px; margin-bottom: 16px; }
.add-input { flex: 1; border: none; outline: none; background: none; font-size: 16px; font-weight: 550; padding: 6px 0; }
.chips { gap: 6px; padding: 8px 0 2px 30px; }
.filters { gap: 8px; margin-bottom: 20px; }
.search { display: flex; align-items: center; gap: 8px; padding: 7px 12px; border-radius: 12px; background: var(--surface); border: 1px solid var(--border); color: var(--text-3); min-width: 220px; transition: box-shadow 0.25s, border-color 0.2s; }
.search:focus-within { border-color: var(--primary); box-shadow: 0 0 0 4px var(--primary-soft); }
.search input { border: none; outline: none; background: none; flex: 1; color: var(--text); }
.goal-chip { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 99px; border: 1px solid var(--border); background: var(--surface); font-size: 13px; font-weight: 650; color: var(--text-2); cursor: pointer; transition: all 0.25s var(--ease-out); }
.goal-chip:hover { transform: translateY(-1px); }
.goal-chip.active { background: var(--text); color: var(--bg); border-color: var(--text); }
.gdot { width: 8px; height: 8px; border-radius: 50%; background: var(--g); }
.sections { display: flex; flex-direction: column; gap: 22px; position: relative; }
.sec-head { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
.sec-label { font-weight: 620; font-size: 14px; }
.sec-label.red { color: var(--red); }
.sec-label.amber { color: var(--amber); }
.sec-label.violet { color: var(--violet); }
.sec-label.cyan { color: var(--cyan); }
.count { font-size: 12px; font-weight: 700; background: var(--surface-2); color: var(--text-3); padding: 1px 8px; border-radius: 99px; }
.list { position: relative; gap: 8px; }
.pad { padding: 4px 4px; }
.section-enter-active, .section-leave-active { transition: all 0.4s var(--ease-out); }
.section-enter-from, .section-leave-to { opacity: 0; transform: translateY(10px); }
.section-move { transition: transform 0.45s var(--ease-out); }
</style>
