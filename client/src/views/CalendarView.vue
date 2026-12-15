<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { useRoute } from 'vue-router';
import { ChevronLeft, ChevronRight, GripVertical, Users, User, Plus, PanelRightClose, PanelRightOpen, Repeat, PauseCircle } from 'lucide-vue-next';
import { askScope } from '../lib/scope.js';
import { describeRepeat, pauseState, shortDay } from '../lib/repeat.js';
import { useApp } from '../stores/app.js';
import { useData } from '../stores/data.js';
import { api } from '../lib/api.js';
import { today, addDays, startOfWeek, range, parseDay, relDay, fmtDuration, localDate } from '../lib/date.js';
import WeekCalendar from '../components/WeekCalendar.vue';
import MonthCalendar from '../components/MonthCalendar.vue';
import EventEditor from '../components/EventEditor.vue';
import Segmented from '../components/Segmented.vue';
import Avatar from '../components/Avatar.vue';

const props = defineProps({ groupId: { type: String, default: null }, embedded: Boolean });
const app = useApp();
const data = useData();
const route = useRoute();

const isMobile = ref(window.innerWidth < 860);
const onResize = () => (isMobile.value = window.innerWidth < 860);
onMounted(() => {
  window.addEventListener('resize', onResize);
  data.loadSeries().catch(() => {});
});
onUnmounted(() => window.removeEventListener('resize', onResize));

const mode = ref(window.innerWidth < 860 ? 'day' : 'week');
const anchor = ref(today());
const source = ref(props.groupId || route.query.group || 'me');
const showTasks = ref(!props.embedded);

// First and last day of the month containing the anchor, padded to whole Monday-Sunday weeks.
const monthDays = computed(() => {
  const a = parseDay(anchor.value);
  const first = localDate(new Date(a.getFullYear(), a.getMonth(), 1));
  const last = localDate(new Date(a.getFullYear(), a.getMonth() + 1, 0));
  return range(startOfWeek(first), addDays(startOfWeek(last), 6));
});
const days = computed(() => {
  if (mode.value === 'month') return monthDays.value;
  if (mode.value === 'day') return [anchor.value];
  if (mode.value === '3day') return range(anchor.value, addDays(anchor.value, 2));
  const s = startOfWeek(anchor.value);
  return range(s, addDays(s, 6));
});
const step = computed(() => ({ day: 1, '3day': 3, week: 7 })[mode.value]);
function move(n) {
  if (mode.value === 'month') {
    const a = parseDay(anchor.value);
    anchor.value = localDate(new Date(a.getFullYear(), a.getMonth() + n, 1));
  } else anchor.value = addDays(anchor.value, n * step.value);
}
function pickDay(d) {
  anchor.value = d;
  mode.value = 'day';
}
const title = computed(() => {
  if (mode.value === 'month') return parseDay(anchor.value).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const a = parseDay(days.value[0]);
  const b = parseDay(days.value[days.value.length - 1]);
  if (days.value.length === 1) return a.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const sameMonth = a.getMonth() === b.getMonth();
  return `${a.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })} – ${b.toLocaleDateString(undefined, sameMonth ? { day: 'numeric' } : { month: 'short', day: 'numeric' })}`;
});

// ---------- Group calendar ----------
const group = ref(null);
const groupData = ref({ events: [], workouts: [] });
const hidden = ref(new Set());
async function loadGroup() {
  if (source.value === 'me') return;
  try {
    const from = new Date(`${days.value[0]}T00:00:00`).toISOString();
    const to = new Date(`${addDays(days.value[days.value.length - 1], 1)}T00:00:00`).toISOString();
    const [g, cal] = await Promise.all([group.value?.id === source.value ? group.value : api.get(`/groups/${source.value}`), api.get(`/groups/${source.value}/calendar?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`)]);
    group.value = g;
    groupData.value = cal;
  } catch (e) {
    app.error(e);
    source.value = 'me';
  }
}
watch([source, days], loadGroup, { immediate: true });
// Live refresh for group calendars
watch(() => data.events, () => source.value !== 'me' && loadGroup());
watch(() => data.groups, () => source.value !== 'me' && loadGroup());

// Ensure personal events for the visible range are loaded
watch(days, async (d) => {
  const r = data.eventRange;
  const from = new Date(`${d[0]}T00:00:00`).toISOString();
  const to = new Date(`${addDays(d[d.length - 1], 1)}T00:00:00`).toISOString();
  if (!r || from < r.from || to > r.to) await data.loadEvents(addDays(d[0], -14), addDays(d[d.length - 1], 30)).catch(() => {});
}, { immediate: true });

const events = computed(() => {
  if (source.value === 'me') return data.events;
  return groupData.value.events.filter((e) => !hidden.value.has(e.user_id)).map((e) => ({ ...e, readonly: true }));
});
const allDay = computed(() => {
  if (source.value === 'me') return [];
  return groupData.value.workouts.filter((w) => !hidden.value.has(w.user_id)).map((w) => ({ id: w.id, day: w.day, title: `${w.member_name.split(' ')[0]}: ${w.title}`, color: w.color }));
});
function toggleMember(id) {
  const s = new Set(hidden.value);
  s.has(id) ? s.delete(id) : s.add(id);
  hidden.value = s;
}

// ---------- Editing ----------
const editorOpen = ref(false);
const editing = ref(null);
function onCreate({ start, end }) {
  if (source.value !== 'me') return;
  editing.value = { start_at: start.toISOString(), end_at: end.toISOString(), kind: 'event' };
  editorOpen.value = true;
}
function onEdit(ev) {
  if (ev.readonly) return;
  editing.value = ev;
  editorOpen.value = true;
}
async function onMove(ev, start, end) {
  try {
    if (ev.recurring) {
      const scope = await askScope('move');
      if (!scope) return data.reloadEvents();
      await data.saveOccurrence(ev, scope, { start_at: start.toISOString(), end_at: end.toISOString() });
      return;
    }
    await data.update('events', ev.id, { start_at: start.toISOString(), end_at: end.toISOString() });
  } catch (e) { app.error(e); }
}
async function onDropTask(taskId, start) {
  const task = data.taskMap[taskId];
  if (!task) return;
  const end = new Date(start.getTime() + (task.estimate_min || 30) * 60000);
  try {
    await data.create('events', { title: task.title, start_at: start.toISOString(), end_at: end.toISOString(), kind: 'block', task_id: task.id });
    app.toast(`Blocked time for “${task.title}”`, 'success', { icon: '🧱' });
  } catch (e) { app.error(e); }
}
// Mobile: tap a task to schedule it at the next free half hour on the visible day
async function quickSchedule(task) {
  const day = mode.value === 'week' && days.value.includes(today()) ? today() : days.value[0];
  const now = new Date();
  const start = parseDay(day);
  if (day === localDate(now)) start.setHours(now.getHours(), now.getMinutes() < 30 ? 30 : 60, 0, 0);
  else start.setHours(9, 0, 0, 0);
  await onDropTask(task.id, start);
}

const scheduledTaskIds = computed(() => new Set(data.events.filter((e) => e.task_id && new Date(e.end_at) > Date.now()).map((e) => e.task_id)));
const DURATIONS = [10, 15, 20, 30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 480];
const durationOptions = (task) => {
  const cur = task.estimate_min || 30;
  return DURATIONS.includes(cur) ? DURATIONS : [...DURATIONS, cur].sort((a, b) => a - b);
};
async function setDuration(task, min) {
  try { await data.update('tasks', task.id, { estimate_min: min }); } catch (e) { app.error(e); }
}
const fmtClock = (d) => new Date(d).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const seriesList = computed(() => data.series.map((sr) => ({
  ...sr,
  rule: describeRepeat(sr.repeat, localDate(new Date(sr.start_at))),
  time: `${fmtClock(sr.start_at)} – ${fmtClock(sr.end_at)}`,
  state: pauseState(sr.pauses),
})));
const unscheduled = computed(() => data.tasks.filter((x) => !x.done && !scheduledTaskIds.value.has(x.id)).sort((a, b) => (a.due_date || '9999') .localeCompare(b.due_date || '9999')));
const modes = computed(() => [{ value: 'day', label: 'Day' }, { value: '3day', label: '3 days' }, ...(isMobile.value ? [] : [{ value: 'week', label: 'Week' }]), { value: 'month', label: 'Month' }]);
</script>

<template>
  <div :class="embedded ? 'embedded' : 'page cal-page'">
    <header class="page-head cal-head">
      <div v-if="!embedded">
        <div class="eyebrow">Calendar</div>
        <h1 class="cal-title"><Transition name="fade" mode="out-in"><span :key="title">{{ title }}</span></Transition></h1>
      </div>
      <h2 v-else class="cal-title"><Transition name="fade" mode="out-in"><span :key="title">{{ title }}</span></Transition></h2>
      <span class="spacer"></span>
      <div class="row wrap controls">
        <select v-if="!groupId && data.groups.length" class="select source" v-model="source">
          <option value="me">My calendar</option>
          <option v-for="g in data.groups" :key="g.id" :value="g.id">{{ g.emoji }} {{ g.name }}</option>
        </select>
        <Segmented v-model="mode" :options="modes" />
        <div class="row nav-btns">
          <button class="btn icon sm" @click="move(-1)"><ChevronLeft :size="18" /></button>
          <button class="btn sm" @click="anchor = today()">Today</button>
          <button class="btn icon sm" @click="move(1)"><ChevronRight :size="18" /></button>
        </div>
        <button v-if="source === 'me' && !embedded" class="btn icon sm ghost hide-mobile" :title="showTasks ? 'Hide tasks' : 'Show tasks'" @click="showTasks = !showTasks">
          <PanelRightClose v-if="showTasks" :size="18" /><PanelRightOpen v-else :size="18" />
        </button>
        <button v-if="source === 'me'" class="btn primary sm" @click="onCreate({ start: new Date(Math.ceil(Date.now() / 1800000) * 1800000), end: new Date(Math.ceil(Date.now() / 1800000) * 1800000 + 3600000) })"><Plus :size="16" /> Event</button>
      </div>
    </header>

    <Transition name="slide-up">
      <div v-if="source !== 'me' && group" class="members row wrap">
        <span class="small muted"><Users :size="14" style="vertical-align: -2px" /> Showing what members share.</span>
        <button v-for="m in group.members" :key="m.id" class="member-chip" :class="{ off: hidden.has(m.id) }" :style="{ '--c': m.color }" @click="toggleMember(m.id)">
          <Avatar :name="m.name" :color="m.color" :size="22" :online="m.online" />
          {{ m.id === app.user.id ? 'You' : m.name.split(' ')[0] }}
        </button>
      </div>
    </Transition>

    <div class="cal-layout" :class="{ 'with-tasks': showTasks && source === 'me' }">
      <div class="card cal-card" :class="{ 'month-mode': mode === 'month' }">
        <Transition name="fade" mode="out-in">
          <MonthCalendar v-if="mode === 'month'" :key="'m' + days[0]" :days="days" :month="parseDay(anchor).getMonth()" :events="events" :all-day="allDay"
            :editable="source === 'me'" :compact="isMobile" @pick-day="pickDay" @edit="onEdit" @create="onCreate" />
          <WeekCalendar v-else key="w" :days="days" :events="events" :all-day="allDay" :editable="source === 'me'"
            @create="onCreate" @edit="onEdit" @move="onMove" @drop-task="onDropTask" />
        </Transition>
      </div>
      <Transition name="panel">
        <aside v-if="showTasks && source === 'me'" class="card task-panel">
          <div class="card-title">Unscheduled tasks <span class="chip">{{ unscheduled.length }}</span></div>
          <p class="tiny faint" style="margin: -8px 0 12px">{{ isMobile ? 'Tap a task to put it in the next free slot on this day.' : 'Drag a task onto the calendar to block time for it.' }}</p>
          <TransitionGroup name="list" tag="div" class="col drag-list">
            <div v-for="task in unscheduled" :key="task.id" class="drag-task" draggable="true"
              @dragstart="(e) => { e.dataTransfer.setData('text/task-id', task.id); e.dataTransfer.effectAllowed = 'copy'; }" @click="isMobile && quickSchedule(task)">
              <GripVertical v-if="!isMobile" :size="15" class="grip" />
              <div class="dt-body">
                <div class="dt-title">{{ task.title }}</div>
                <div class="tiny faint dt-meta">
                  <span>{{ task.due_date ? relDay(task.due_date) : 'No date' }}</span>
                  <select class="dur-select" :value="task.estimate_min || 30" title="How long this task takes" draggable="false"
                    @mousedown.stop @click.stop @dragstart.prevent.stop @change="(e) => setDuration(task, +e.target.value)">
                    <option v-for="m in durationOptions(task)" :key="m" :value="m">{{ fmtDuration(m) }}</option>
                  </select>
                </div>
              </div>
            </div>
          </TransitionGroup>
          <p v-if="!unscheduled.length" class="small faint">Every task has a slot. 🙌</p>

          <div class="card-title series-title"><Repeat :size="16" /> Repeating <span class="chip">{{ data.series.length }}</span></div>
          <p v-if="!data.series.length" class="tiny faint">Set "Repeat" on an event, or quick add "work 8am-4pm every sun-thu".</p>
          <TransitionGroup name="list" tag="div" class="col drag-list">
            <button v-for="sr in seriesList" :key="sr.id" class="series-row" :class="{ paused: sr.state?.now }" @click="onEdit(sr)">
              <div class="dt-title">{{ sr.title }}</div>
              <div class="tiny faint">{{ sr.rule }} · {{ sr.time }}</div>
              <div v-if="sr.state" class="tiny pause-chip" :class="{ now: sr.state.now }">
                <PauseCircle :size="12" /> {{ sr.state.now ? `Paused until ${shortDay(sr.state.pause.to_day)}` : `Pausing ${shortDay(sr.state.pause.from_day)} – ${shortDay(sr.state.pause.to_day)}` }}
              </div>
            </button>
          </TransitionGroup>
        </aside>
      </Transition>
    </div>

    <EventEditor :open="editorOpen" :event="editing" @close="editorOpen = false" />
  </div>
</template>

<style scoped>
.cal-page { max-width: 1400px; padding-bottom: 30px; }
.cal-head { margin-bottom: 16px; }
.cal-title { min-width: 280px; }
.controls { gap: 10px; }
.nav-btns { gap: 4px; }
.source { width: auto; padding: 7px 12px; font-weight: 650; font-size: 13.5px; }
.members { gap: 8px; margin-bottom: 14px; }
.member-chip { display: inline-flex; align-items: center; gap: 7px; padding: 4px 12px 4px 4px; border-radius: 99px; border: 1.5px solid var(--c); background: color-mix(in srgb, var(--c) 10%, var(--surface)); font-weight: 650; font-size: 13px; cursor: pointer; transition: all 0.3s var(--ease-out); }
.member-chip.off { opacity: 0.4; border-color: var(--border); background: var(--surface); filter: grayscale(1); }
.cal-layout { display: grid; grid-template-columns: 1fr; gap: 16px; transition: grid-template-columns 0.5s var(--ease-out); }
.cal-layout.with-tasks { grid-template-columns: 1fr 280px; }
.cal-card.month-mode { padding: 14px 6px 6px; }
.cal-card { padding: 14px 10px 0 4px; height: calc(100vh - 190px); min-height: 520px; overflow: hidden; }
.embedded .cal-card { height: 640px; }
.task-panel { height: calc(100vh - 190px); min-height: 520px; overflow-y: auto; padding: 16px; }
.drag-list { position: relative; gap: 6px; }
.series-title { margin-top: 22px; display: flex; align-items: center; gap: 8px; }
.series-row { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; text-align: left; width: 100%; padding: 10px 12px; border-radius: 12px; background: var(--surface-2); border: 1px solid transparent; cursor: pointer; transition: border-color 0.2s, background 0.2s, transform 0.25s var(--ease-out); }
.series-row:hover { border-color: var(--border-strong); background: var(--surface); transform: translateX(-3px); }
.series-row.paused .dt-title { color: var(--text-3); }
.pause-chip { display: inline-flex; align-items: center; gap: 4px; margin-top: 3px; color: var(--text-2); font-weight: 600; }
.pause-chip.now { color: var(--amber); }
.drag-task { display: flex; gap: 8px; align-items: center; padding: 10px; border-radius: 12px; background: var(--surface-2); border: 1px solid transparent; cursor: grab; transition: all 0.25s var(--ease-out); }
.drag-task:hover { border-color: var(--primary); transform: translateX(-3px); background: var(--surface); box-shadow: var(--shadow-sm); }
.drag-task:active { cursor: grabbing; transform: scale(0.97) rotate(-1deg); }
.grip { color: var(--text-3); flex: none; }
.dt-body { min-width: 0; flex: 1; }
.dt-meta { display: flex; align-items: center; gap: 6px; margin-top: 2px; }
.dur-select { appearance: none; -webkit-appearance: none; border: 1px solid var(--border); background: var(--surface); color: var(--text-2); font: inherit; font-weight: 600; padding: 2px 8px; border-radius: 999px; cursor: pointer; transition: border-color 0.2s; }
.dur-select:hover, .dur-select:focus { border-color: var(--border-strong); outline: none; }
.dt-title { font-weight: 650; font-size: 13.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.panel-enter-active, .panel-leave-active { transition: all 0.4s var(--ease-out); }
.panel-enter-from, .panel-leave-to { opacity: 0; transform: translateX(20px); }
@media (max-width: 860px) {
  .cal-layout.with-tasks { grid-template-columns: 1fr; }
  .cal-card { height: 70vh; }
  .task-panel { height: auto; min-height: 0; }
  .hide-mobile { display: none; }
  .cal-title { min-width: 0; font-size: 22px; }
}
</style>
