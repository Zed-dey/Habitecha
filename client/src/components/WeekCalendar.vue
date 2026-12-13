<script setup>
import { Repeat } from 'lucide-vue-next';
import { computed, ref, onMounted, onUnmounted } from 'vue';
import { parseDay, localDate, today, fmtTime } from '../lib/date.js';

const props = defineProps({
  days: { type: Array, required: true },
  events: { type: Array, default: () => [] },
  allDay: { type: Array, default: () => [] }, // [{day, title, color}]
  editable: { type: Boolean, default: true },
  startHour: { type: Number, default: 0 },
  endHour: { type: Number, default: 24 },
});
const emit = defineEmits(['create', 'edit', 'move', 'drop-task']);

const HOUR = 54;
const SNAP = 15;
const hours = computed(() => Array.from({ length: props.endHour - props.startHour }, (_, i) => props.startHour + i));
const KIND_COLORS = { event: 'var(--blue)', block: 'var(--cyan)', focus: 'var(--violet)', workout: 'var(--mint)' };

const now = ref(new Date());
let timer;
onMounted(() => {
  timer = setInterval(() => (now.value = new Date()), 30000);
  // Scroll to a sensible hour
  // The grid covers the whole day; open it a little before the current hour.
  const h = Math.max(props.startHour, Math.min(new Date().getHours() - 1, props.endHour - 8));
  scroller.value?.scrollTo({ top: (h - props.startHour) * HOUR, behavior: 'smooth' });
});
onUnmounted(() => clearInterval(timer));

const scroller = ref(null);
const minutesOf = (d) => d.getHours() * 60 + d.getMinutes();
const yFor = (min) => ((min - props.startHour * 60) / 60) * HOUR;

/** Lay out a day's events in side-by-side lanes when they overlap. */
function layout(dayEvents) {
  const sorted = [...dayEvents].sort((a, b) => a.s - b.s || b.e - a.e);
  const out = [];
  let cluster = [];
  let clusterEnd = -1;
  const flush = () => {
    const lanes = [];
    for (const ev of cluster) {
      let lane = lanes.findIndex((end) => end <= ev.s);
      if (lane === -1) lane = lanes.push(0) - 1;
      lanes[lane] = ev.e;
      ev.lane = lane;
    }
    for (const ev of cluster) out.push({ ...ev, lanes: lanes.length });
    cluster = [];
  };
  for (const ev of sorted) {
    if (ev.s >= clusterEnd && cluster.length) flush();
    cluster.push(ev);
    clusterEnd = Math.max(clusterEnd, ev.e);
  }
  if (cluster.length) flush();
  return out;
}

const columns = computed(() =>
  props.days.map((day) => {
    const dStart = parseDay(day).getTime();
    const dEnd = dStart + 86400000;
    const evs = props.events
      .filter((e) => new Date(e.start_at).getTime() < dEnd && new Date(e.end_at).getTime() > dStart)
      .map((e) => {
        const s = Math.max(new Date(e.start_at).getTime(), dStart);
        const en = Math.min(new Date(e.end_at).getTime(), dEnd);
        return { ev: e, s: minutesOf(new Date(s)), e: en >= dEnd ? 24 * 60 : minutesOf(new Date(en)) };
      });
    return { day, items: layout(evs), allDay: props.allDay.filter((a) => a.day === day) };
  }),
);

const hasAllDay = computed(() => props.allDay.length > 0);

// ---------- Pointer interactions ----------
const drag = ref(null); // {type:'create'|'move'|'resize', day, startMin, endMin, ev, offset}
const dropPreview = ref(null); // {day, min}

function minFromEvent(e, colEl) {
  const rect = colEl.getBoundingClientRect();
  const y = e.clientY - rect.top;
  const min = props.startHour * 60 + (y / HOUR) * 60;
  return Math.max(props.startHour * 60, Math.min(props.endHour * 60, Math.round(min / SNAP) * SNAP));
}
function colAt(e) {
  const el = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-day]');
  return el ? { el, day: el.dataset.day } : null;
}

function onColDown(e, day) {
  if (!props.editable || e.button !== 0 || e.target.closest('.ev')) return;
  const m = minFromEvent(e, e.currentTarget);
  drag.value = { type: 'create', day, startMin: m, endMin: m + 30, anchor: m, moved: false };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp, { once: true });
}
function onEvDown(e, item, day, resize = false) {
  if (!props.editable || item.ev.readonly) return;
  e.stopPropagation();
  const col = e.currentTarget.closest('[data-day]');
  const m = minFromEvent(e, col);
  drag.value = { type: resize ? 'resize' : 'move', day, ev: item.ev, startMin: item.s, endMin: item.e, offset: m - item.s, moved: false, x: e.clientX, y: e.clientY };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp, { once: true });
}
function onMove(e) {
  const d = drag.value;
  if (!d) return;
  const c = colAt(e);
  if (!c) return;
  const m = minFromEvent(e, c.el);
  if (d.type === 'create') {
    d.moved = true;
    d.startMin = Math.min(d.anchor, m);
    d.endMin = Math.max(d.anchor + SNAP, m);
  } else if (d.type === 'move') {
    if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 4) d.moved = true;
    const len = d.endMin - d.startMin;
    const s = Math.max(props.startHour * 60, Math.min(props.endHour * 60 - len, m - d.offset));
    d.day = c.day;
    d.startMin = s;
    d.endMin = s + len;
  } else if (d.type === 'resize') {
    d.moved = true;
    d.endMin = Math.max(d.startMin + SNAP, m);
  }
}
const toDate = (day, min) => {
  const d = parseDay(day);
  d.setMinutes(min);
  return d;
};
function onUp() {
  window.removeEventListener('pointermove', onMove);
  const d = drag.value;
  drag.value = null;
  if (!d) return;
  if (d.type === 'create') {
    const start = toDate(d.day, d.startMin);
    const end = toDate(d.day, d.moved ? d.endMin : d.startMin + 60);
    emit('create', { start, end });
  } else if (!d.moved) {
    emit('edit', d.ev);
  } else {
    emit('move', d.ev, toDate(d.day, d.startMin), toDate(d.day, d.endMin));
  }
}

// HTML5 drop of tasks from the side panel
function onDragOver(e, day) {
  if (!e.dataTransfer.types.includes('text/task-id')) return;
  e.preventDefault();
  dropPreview.value = { day, min: minFromEvent(e, e.currentTarget) };
}
function onDrop(e, day) {
  const id = e.dataTransfer.getData('text/task-id');
  dropPreview.value = null;
  if (!id) return;
  e.preventDefault();
  emit('drop-task', id, toDate(day, minFromEvent(e, e.currentTarget)));
}

const style = (item) => {
  const top = yFor(item.s);
  const h = Math.max(18, yFor(item.e) - top - 2);
  const w = 100 / item.lanes;
  return {
    top: `${top}px`,
    height: `${h}px`,
    left: `calc(${item.lane * w}% + 2px)`,
    width: `calc(${w}% - 4px)`,
    '--c': item.ev.color || KIND_COLORS[item.ev.kind] || KIND_COLORS.event,
  };
};
const nowY = computed(() => yFor(minutesOf(now.value)));
const todayStr = computed(() => localDate(now.value));
const fmtH = (h) => new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' });
const fmtMin = (m) => fmtTime(new Date(2000, 0, 1, 0, m));
</script>

<template>
  <div class="cal" :style="{ '--cols': days.length }">
    <div class="cal-head">
      <div class="gutter"></div>
      <div v-for="d in days" :key="d" class="day-head" :class="{ today: d === today() }">
        <span class="dname">{{ parseDay(d).toLocaleDateString(undefined, { weekday: 'short' }) }}</span>
        <span class="dnum">{{ parseDay(d).getDate() }}</span>
      </div>
    </div>
    <div v-if="hasAllDay" class="allday-row">
      <div class="gutter tiny faint">all-day</div>
      <div v-for="c in columns" :key="c.day" class="allday-cell">
        <span v-for="a in c.allDay" :key="a.id" class="allday" :style="{ '--c': a.color }" :title="a.title">{{ a.title }}</span>
      </div>
    </div>
    <div ref="scroller" class="cal-body">
      <div class="grid-wrap" :style="{ height: hours.length * HOUR + 'px' }">
        <div class="gutter hours">
          <div v-for="h in hours" :key="h" class="hour-label" :style="{ top: (h - startHour) * HOUR + 'px' }">{{ fmtH(h) }}</div>
        </div>
        <div class="cols">
          <div v-for="h in hours" :key="'l' + h" class="hline" :style="{ top: (h - startHour) * HOUR + 'px' }"></div>
          <div v-for="(c, ci) in columns" :key="c.day" class="col" :class="{ today: c.day === todayStr }" :data-day="c.day"
            @pointerdown="onColDown($event, c.day)" @dragover="onDragOver($event, c.day)" @dragleave="dropPreview = null" @drop="onDrop($event, c.day)">
            <TransitionGroup name="ev">
              <div v-for="(item, i) in c.items" :key="item.ev.id" class="ev" :class="[item.ev.kind, { dragging: drag?.ev?.id === item.ev.id && drag.moved, busy: item.ev.busy, short: item.e - item.s < 40 }]"
                :style="{ ...style(item), '--d': (ci * 3 + i) * 25 + 'ms' }" @pointerdown="onEvDown($event, item, c.day)">
                <div class="ev-title"><Repeat v-if="item.ev.recurring || item.ev.series_id" :size="11" class="ev-rep" />{{ item.ev.title }}</div>
                <div class="ev-time">{{ fmtMin(item.s) }} – {{ fmtMin(item.e) }}<template v-if="item.ev.member_name"> · {{ item.ev.member_name }}</template></div>
                <div v-if="editable && !item.ev.readonly" class="resize" @pointerdown="onEvDown($event, item, c.day, true)"></div>
              </div>
            </TransitionGroup>
            <div v-if="drag && drag.day === c.day && (drag.type !== 'move' || drag.moved)" class="ghost" :style="{ top: yFor(drag.startMin) + 'px', height: Math.max(14, yFor(drag.endMin) - yFor(drag.startMin)) + 'px' }">
              {{ fmtMin(drag.startMin) }} – {{ fmtMin(drag.endMin) }}
            </div>
            <div v-if="dropPreview && dropPreview.day === c.day" class="ghost drop" :style="{ top: yFor(dropPreview.min) + 'px', height: HOUR / 2 + 'px' }">Drop to schedule · {{ fmtMin(dropPreview.min) }}</div>
            <div v-if="c.day === todayStr && nowY > 0" class="now" :style="{ top: nowY + 'px' }"><span></span></div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.cal { display: flex; flex-direction: column; min-height: 0; height: 100%; user-select: none; }
.cal-head, .allday-row { display: grid; grid-template-columns: 56px repeat(var(--cols), 1fr); }
.cal-head { padding-bottom: 8px; border-bottom: 1px solid var(--border); }
.day-head { display: flex; flex-direction: column; align-items: center; gap: 2px; }
.dname { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-3); }
.dnum { width: 34px; height: 34px; display: grid; place-items: center; border-radius: 50%; font-weight: 600; font-size: 15px; transition: all 0.3s var(--ease-spring); }
.day-head.today .dnum { background: var(--primary); color: var(--on-primary); }
.day-head.today .dname { color: var(--text); }
.allday-row { border-bottom: 1px solid var(--border); padding: 4px 0; }
.allday-row .gutter { display: grid; place-items: center; }
.allday-cell { display: flex; flex-direction: column; gap: 2px; padding: 0 2px; }
.allday { font-size: 11.5px; font-weight: 650; padding: 2px 6px; border-radius: 6px; background: color-mix(in srgb, var(--c) 18%, var(--surface)); color: var(--c); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cal-body { flex: 1; overflow-y: auto; position: relative; min-height: 0; }
.grid-wrap { position: relative; display: grid; grid-template-columns: 56px 1fr; }
.hours { position: relative; }
.hour-label { position: absolute; right: 8px; transform: translateY(-50%); font-size: 11px; font-weight: 600; color: var(--text-3); white-space: nowrap; }
.hour-label:first-child { transform: translateY(2px); }
.cols { position: relative; display: grid; grid-template-columns: repeat(var(--cols), 1fr); }
.hline { position: absolute; left: 0; right: 0; border-top: 1px solid var(--border); pointer-events: none; }
.col { position: relative; border-left: 1px solid var(--border); cursor: crosshair; touch-action: pan-y; }
.col.today { background: color-mix(in srgb, var(--surface-2) 55%, transparent); }

.ev {
  position: absolute;
  z-index: 2;
  overflow: hidden;
  border-radius: 6px;
  padding: 4px 7px;
  background: color-mix(in srgb, var(--c) 12%, var(--surface));
  border-left: 2px solid var(--c);
  color: color-mix(in srgb, var(--c) 55%, var(--text));
  cursor: pointer;
  transition: top 0.35s var(--ease-out), left 0.35s var(--ease-out), width 0.35s var(--ease-out), height 0.35s var(--ease-out), box-shadow 0.25s, transform 0.25s var(--ease-spring);
  animation: ev-in 0.5s var(--ease-out) both;
  animation-delay: var(--d);
}
.ev:hover { box-shadow: var(--shadow); z-index: 3; }
.ev.dragging { opacity: 0.35; }
.ev.block { background: repeating-linear-gradient(135deg, color-mix(in srgb, var(--c) 16%, var(--surface)) 0 8px, color-mix(in srgb, var(--c) 10%, var(--surface)) 8px 16px); }
.ev.busy { background: repeating-linear-gradient(45deg, var(--surface-2) 0 6px, var(--bg-2) 6px 12px); color: var(--text-2); }
.ev-title { font-weight: 600; font-size: 12.5px; line-height: 1.25; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ev-time { font-size: 11px; opacity: 0.8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ev.short { display: flex; gap: 6px; align-items: center; padding-top: 1px; }
.ev.short .ev-time { display: none; }
.resize { position: absolute; left: 0; right: 0; bottom: 0; height: 8px; cursor: ns-resize; }
@keyframes ev-in { from { opacity: 0; transform: scale(0.9) translateY(6px); } to { opacity: 1; transform: none; } }
.ev-leave-active { transition: opacity 0.2s, transform 0.2s; }
.ev-leave-to { opacity: 0; transform: scale(0.9); }

.ghost { position: absolute; left: 3px; right: 3px; z-index: 4; border-radius: 10px; border: 1.5px dashed var(--text-3); background: var(--primary-soft); color: var(--text); font-size: 11.5px; font-weight: 600; padding: 3px 7px; pointer-events: none; animation: ghost-in 0.25s var(--ease-spring); }
.ghost.drop { border-color: var(--text-2); background: var(--surface-2); color: var(--text); }
@keyframes ghost-in { from { transform: scaleY(0.6); opacity: 0; } to { transform: none; opacity: 1; } }

.now { position: absolute; left: 0; right: 0; height: 1.5px; background: var(--red); z-index: 5; pointer-events: none; transition: top 1s linear; }
.now span { position: absolute; left: -5px; top: -4px; width: 10px; height: 10px; border-radius: 50%; background: var(--red); animation: now-pulse 2s infinite; }
@keyframes now-pulse { 0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--red) 50%, transparent); } 100% { box-shadow: 0 0 0 8px transparent; } }
.ev-rep { display: inline-block; vertical-align: -1px; margin-right: 3px; opacity: 0.7; }
</style>
