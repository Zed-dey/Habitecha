<script>
import { reactive } from 'vue';
// Which tasks have their checklist open, shared by every list the task shows up in.
const expanded = reactive(new Set());
</script>
<script setup>
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { CalendarDays, Hourglass, Star, Flame, Timer, Pencil, Trash2, Clock, ListChecks, ChevronDown, Check } from 'lucide-vue-next';
import CheckBox from './CheckBox.vue';
import { useData } from '../stores/data.js';
import { useApp } from '../stores/app.js';
import { relDay, today, fmtDuration } from '../lib/date.js';
import { confettiFrom } from '../lib/confetti.js';
import { isTouch, buzz } from '../lib/mobile.js';

const props = defineProps({ task: Object, draggable: Boolean, compact: Boolean });
const emit = defineEmits(['edit']);
const data = useData();
const app = useApp();
const router = useRouter();
const el = ref(null);

const goal = computed(() => data.goalMap[props.task.goal_id]);
const overdue = computed(() => !props.task.done && props.task.due_date && props.task.due_date < today());
const isTop3 = computed(() => props.task.top3_date === today());
const subs = computed(() => props.task.subtasks || []);
const subsDone = computed(() => subs.value.filter((x) => x.done).length);
const open = computed(() => expanded.has(props.task.id));
const toggleOpen = () => (expanded.has(props.task.id) ? expanded.delete(props.task.id) : expanded.add(props.task.id));

async function toggleSub(item) {
  const list = subs.value.map((x) => (x.id === item.id ? { ...x, done: !x.done } : x));
  try {
    await data.update('tasks', props.task.id, { subtasks: list });
    if (!item.done && !props.task.done && list.every((x) => x.done)) {
      app.toast(`All items ticked. Complete “${props.task.title}”?`, 'success', {
        icon: '🧺',
        duration: 6000,
        action: { label: 'Complete', run: () => toggle() },
      });
    }
  } catch (e) { app.error(e); }
}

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
      action: { label: 'Undo', run: () => data.create('tasks', { title: t.title, notes: t.notes, due_date: t.due_date, due_time: t.due_time, estimate_min: t.estimate_min, goal_id: t.goal_id, priority: t.priority, top3_date: t.top3_date, subtasks: t.subtasks }) },
    });
  } catch (e) {
    app.error(e);
  }
}
// ---------- Phones: swipe right to complete, left to delete ----------
const dx = ref(0);
const swiping = ref(false);
let start = null;
let axis = null; // 'x' once the finger clearly moves sideways, 'y' for scrolling
const THRESHOLD = 90;
function onTouchStart(e) {
  const p = e.touches[0];
  start = { x: p.clientX, y: p.clientY };
  axis = null;
}
function onTouchMove(e) {
  if (!start) return;
  const p = e.touches[0];
  const mx = p.clientX - start.x;
  const my = p.clientY - start.y;
  if (!axis) {
    if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
    axis = Math.abs(mx) > Math.abs(my) * 1.3 ? 'x' : 'y';
  }
  if (axis !== 'x') return;
  if (e.cancelable) e.preventDefault();
  swiping.value = true;
  const before = Math.abs(dx.value) >= THRESHOLD;
  dx.value = mx;
  if (!before && Math.abs(mx) >= THRESHOLD) buzz();
}
function onTouchEnd() {
  const d = dx.value;
  start = null;
  axis = null;
  if (!swiping.value) return;
  dx.value = 0;
  setTimeout(() => (swiping.value = false), 50); // swallow the click that follows
  if (d >= THRESHOLD) toggle();
  else if (d <= -THRESHOLD) remove();
}
const swipeStyle = computed(() => (dx.value ? { transform: `translateX(${dx.value}px)`, transition: 'none' } : null));
const onBodyClick = () => { if (!swiping.value) emit('edit', props.task); };

function focus() {
  router.push({ path: '/focus', query: { task: props.task.id } });
}
function onDragStart(e) {
  e.dataTransfer.setData('text/task-id', props.task.id);
  e.dataTransfer.effectAllowed = 'copy';
}
</script>

<template>
  <div class="swipe" :class="{ right: dx > 0, left: dx < 0, armed: Math.abs(dx) >= 90 }">
  <div v-if="isTouch && dx" class="swipe-bg" aria-hidden="true">
    <span class="sb-done"><Check :size="20" />{{ task.done ? 'Not done' : 'Done' }}</span>
    <span class="sb-del">Delete<Trash2 :size="18" /></span>
  </div>
  <div ref="el" class="task" :class="{ done: task.done, compact, top3: isTop3 && !task.done, touch: isTouch }" :style="swipeStyle" :draggable="draggable && !task.done && !isTouch" @dragstart="onDragStart" @dblclick="emit('edit', task)"
    @touchstart.passive="onTouchStart" @touchmove="onTouchMove" @touchend="onTouchEnd" @touchcancel="onTouchEnd">
    <CheckBox :checked="task.done" :color="'var(--accent)'" @toggle="toggle" />
    <div class="body" @click="onBodyClick">
      <div class="title">
        <Star v-if="isTop3" :size="14" class="star" fill="currentColor" />
        <span class="t">{{ task.title }}</span>
      </div>
      <div v-if="!compact || task.due_date || goal || subs.length" class="meta">
        <span v-if="task.due_date" class="m" :class="{ overdue }"><CalendarDays :size="12" />{{ relDay(task.due_date) }}<template v-if="task.due_time"> · {{ task.due_time.slice(0, 5) }}</template></span>
        <span v-if="task.estimate_min" class="m"><Hourglass :size="12" />{{ fmtDuration(task.estimate_min) }}</span>
        <span v-if="task.priority" class="m prio"><Flame v-for="n in task.priority" :key="n" :size="12" /></span>
        <span v-if="goal" class="goal" :style="{ '--g': goal.color }">{{ goal.title }}</span>
        <button v-if="subs.length" class="m subs-btn" :class="{ all: subsDone === subs.length }" :aria-expanded="open" @click.stop="toggleOpen"><ListChecks :size="12" />{{ subsDone }}/{{ subs.length }}<ChevronDown :size="12" class="chev" :class="{ open }" /></button>
      </div>
    </div>
    <div class="actions">
      <button v-if="!task.done" class="btn icon sm ghost" title="Start focus" @click.stop="focus"><Timer :size="16" /></button>
      <button class="btn icon sm ghost" title="Edit" @click.stop="emit('edit', task)"><Pencil :size="15" /></button>
      <button class="btn icon sm ghost danger" title="Delete" @click.stop="remove"><Trash2 :size="15" /></button>
    </div>
    <div v-if="open && subs.length" class="checklist" @dblclick.stop>
      <button v-for="it in subs" :key="it.id" class="ci" :class="{ done: it.done }" @click.stop="toggleSub(it)">
        <span class="box" :class="{ on: it.done }"><svg viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9" /></svg></span>
        <span class="ci-t">{{ it.title }}</span>
      </button>
    </div>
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
  flex-wrap: wrap;
}
.task:hover { border-color: var(--border-strong); }
.task[draggable='true'] { cursor: grab; }
.task[draggable='true']:active { cursor: grabbing; }
.task.top3 { box-shadow: inset 3px 0 0 var(--amber); }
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
.subs-btn { border: none; background: none; padding: 0; font: inherit; color: inherit; cursor: pointer; }
.subs-btn:hover { color: var(--text); }
.subs-btn.all { color: var(--mint); }
.chev { transition: transform 0.3s var(--ease-spring); }
.chev.open { transform: rotate(180deg); }
.checklist { flex-basis: 100%; display: flex; flex-direction: column; padding: 2px 0 0 36px; }
.ci { display: flex; align-items: center; gap: 10px; padding: 7px 4px; border: none; background: none; font: inherit; color: var(--text); text-align: left; cursor: pointer; border-radius: 8px; }
.ci:hover { background: var(--surface-2); }
.ci + .ci { border-top: 1px solid var(--border); border-radius: 0; }
.box { flex: none; width: 18px; height: 18px; border-radius: 6px; border: 2px solid var(--border-strong); display: grid; place-items: center; transition: all 0.2s; }
.box svg { width: 14px; height: 14px; fill: none; stroke: var(--surface); stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; opacity: 0; }
.box.on { background: var(--accent); border-color: var(--accent); }
.box.on svg { opacity: 1; }
.ci.done .ci-t { color: var(--text-3); text-decoration: line-through; }
.ci-t { font-size: 14px; }
.swipe { position: relative; border-radius: 14px; }
.swipe-bg { position: absolute; inset: 0; border-radius: 14px; display: flex; align-items: center; justify-content: space-between; padding: 0 20px; font-weight: 650; font-size: 14px; color: #fff; background: var(--text-3); transition: background-color 0.2s; }
.swipe-bg span { display: inline-flex; align-items: center; gap: 8px; }
.swipe.right .sb-del, .swipe.left .sb-done { visibility: hidden; }
.swipe.right.armed .swipe-bg { background: var(--mint); }
.swipe.left.armed .swipe-bg { background: var(--red); }
.task.touch { touch-action: pan-y; }
/* Phones: the whole row opens the task (delete and focus are in there too); swipe for quick actions */
.task.touch .actions { display: none; }
</style>
