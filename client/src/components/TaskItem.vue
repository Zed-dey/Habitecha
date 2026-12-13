<script setup>
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { CalendarDays, Hourglass, Star, Flame, Timer, Pencil, Trash2, Clock } from 'lucide-vue-next';
import CheckBox from './CheckBox.vue';
import { useData } from '../stores/data.js';
import { useApp } from '../stores/app.js';
import { relDay, today, fmtDuration } from '../lib/date.js';
import { confettiFrom } from '../lib/confetti.js';

const props = defineProps({ task: Object, draggable: Boolean, compact: Boolean });
const emit = defineEmits(['edit']);
const data = useData();
const app = useApp();
const router = useRouter();
const el = ref(null);

const goal = computed(() => data.goalMap[props.task.goal_id]);
const overdue = computed(() => !props.task.done && props.task.due_date && props.task.due_date < today());
const isTop3 = computed(() => props.task.top3_date === today());

async function toggle() {
  const wasDone = props.task.done;
  try {
    await data.toggleTask(props.task);
    if (!wasDone) {
      if (isTop3.value) {
        confettiFrom(el.value, { count: 70 });
        const remaining = data.tasks.filter((t) => t.top3_date === today() && !t.done).length;
        if (remaining === 0) app.toast('All top 3 done. Incredible day!', 'success', { icon: '🏆' });
      }
      app.toast('Task done · +10 XP', 'success', {
        icon: '✅',
        duration: 3000,
        action: { label: 'Undo', run: () => data.toggleTask({ ...props.task, done: true }) },
      });
    }
  } catch (e) {
    app.error(e);
  }
}
async function remove() {
  const t = props.task;
  try {
    await data.remove('tasks', t.id);
    app.toast(`Deleted “${t.title}”`, 'info', {
      action: { label: 'Undo', run: () => data.create('tasks', { title: t.title, notes: t.notes, due_date: t.due_date, due_time: t.due_time, estimate_min: t.estimate_min, goal_id: t.goal_id, priority: t.priority, top3_date: t.top3_date }) },
    });
  } catch (e) {
    app.error(e);
  }
}
function focus() {
  router.push({ path: '/focus', query: { task: props.task.id } });
}
function onDragStart(e) {
  e.dataTransfer.setData('text/task-id', props.task.id);
  e.dataTransfer.effectAllowed = 'copy';
}
</script>

<template>
  <div ref="el" class="task" :class="{ done: task.done, compact, top3: isTop3 && !task.done }" :draggable="draggable && !task.done" @dragstart="onDragStart" @dblclick="emit('edit', task)">
    <CheckBox :checked="task.done" :color="goal?.color || 'var(--primary)'" @toggle="toggle" />
    <div class="body" @click="emit('edit', task)">
      <div class="title">
        <Star v-if="isTop3" :size="14" class="star" fill="currentColor" />
        <span class="t">{{ task.title }}</span>
      </div>
      <div v-if="!compact || task.due_date || goal" class="meta">
        <span v-if="task.due_date" class="m" :class="{ overdue }"><CalendarDays :size="12" />{{ relDay(task.due_date) }}<template v-if="task.due_time"> · {{ task.due_time.slice(0, 5) }}</template></span>
        <span v-if="task.estimate_min" class="m"><Hourglass :size="12" />{{ fmtDuration(task.estimate_min) }}</span>
        <span v-if="task.priority" class="m prio"><Flame v-for="n in task.priority" :key="n" :size="12" /></span>
        <span v-if="goal" class="goal" :style="{ '--g': goal.color }">{{ goal.title }}</span>
      </div>
    </div>
    <div class="actions">
      <button v-if="!task.done" class="btn icon sm ghost" title="Start focus" @click.stop="focus"><Timer :size="16" /></button>
      <button class="btn icon sm ghost" title="Edit" @click.stop="emit('edit', task)"><Pencil :size="15" /></button>
      <button class="btn icon sm ghost danger" title="Delete" @click.stop="remove"><Trash2 :size="15" /></button>
    </div>
  </div>
</template>

<style scoped>
.task {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 12px;
  border-radius: 14px;
  background: var(--surface);
  border: 1px solid var(--border);
  transition: transform 0.3s var(--ease-out), box-shadow 0.3s var(--ease-out), background-color 0.3s, opacity 0.4s;
}
.task:hover { box-shadow: var(--shadow); transform: translateY(-1px); }
.task[draggable='true'] { cursor: grab; }
.task[draggable='true']:active { cursor: grabbing; }
.task.top3 { border-color: color-mix(in srgb, var(--amber) 40%, transparent); background: linear-gradient(90deg, rgba(245, 158, 11, 0.07), var(--surface) 60%); }
.body { flex: 1; min-width: 0; cursor: pointer; }
.title { display: flex; align-items: center; gap: 6px; font-weight: 600; }
.t { position: relative; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.t::after { content: ''; position: absolute; left: 0; top: 52%; height: 2px; width: 0; background: var(--text-3); border-radius: 2px; transition: width 0.4s var(--ease-out); }
.task.done .t { color: var(--text-3); }
.task.done .t::after { width: 100%; }
.task.done { opacity: 0.7; }
.star { color: var(--amber); flex: none; animation: pop 0.5s var(--ease-spring); }
.meta { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 3px; font-size: 12px; color: var(--text-3); font-weight: 550; }
.m { display: inline-flex; align-items: center; gap: 4px; }
.m.overdue { color: var(--red); font-weight: 700; }
.prio { color: var(--pink); gap: 0; }
.goal { display: inline-flex; align-items: center; gap: 5px; color: var(--g); font-weight: 650; }
.goal::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--g); }
.actions { display: flex; gap: 2px; opacity: 0; transform: translateX(6px); transition: opacity 0.2s, transform 0.3s var(--ease-out); }
.task:hover .actions { opacity: 1; transform: none; }
.compact { padding: 9px 10px; }
@media (hover: none) { .actions { opacity: 1; transform: none; } .actions .btn:not(:first-child) { display: none; } }
</style>
