<script setup>
import { Repeat } from 'lucide-vue-next';
/**
 * Month grid (starts on the user's first day of the week). Shows up to a few events per day with "+N more";
 * click a day to open it in day view, the hover "+" adds an event, click an
 * event to edit it.
 */
import { computed } from 'vue';
import { today, addDays, parseDay, localDate } from '../lib/date.js';

const props = defineProps({
  days: Array, // every day shown, whole weeks, from the first day of the week
  month: Number, // 0-11, the month being shown
  events: { type: Array, default: () => [] },
  allDay: { type: Array, default: () => [] }, // {id, day, title, color}
  editable: Boolean,
  compact: Boolean, // phones: dots instead of titles
});
const emit = defineEmits(['pick-day', 'edit', 'create']);

const KIND_COLORS = { event: 'var(--blue)', block: 'var(--cyan)', focus: 'var(--violet)', workout: 'var(--mint)' };
const t = today();
const MAX = 3;

// Bucket events by every local day they touch.
const byDay = computed(() => {
  const m = {};
  const first = props.days[0];
  const last = props.days[props.days.length - 1];
  for (const ev of props.events) {
    const s = new Date(ev.start_at);
    const e = new Date(new Date(ev.end_at).getTime() - 1);
    let d = localDate(s);
    const end = localDate(e < s ? s : e);
    if (end < first || d > last) continue;
    if (d < first) d = first;
    for (let i = 0; d <= end && d <= last && i < 60; i++, d = addDays(d, 1)) (m[d] ||= []).push(ev);
  }
  for (const a of props.allDay) (m[a.day] ||= []).push({ ...a, allDay: true });
  for (const k of Object.keys(m)) m[k].sort((a, b) => (a.allDay ? -1 : b.allDay ? 1 : new Date(a.start_at) - new Date(b.start_at)));
  return m;
});
const weeks = computed(() => {
  const out = [];
  for (let i = 0; i < props.days.length; i += 7) out.push(props.days.slice(i, i + 7));
  return out;
});
const dayNames = computed(() => props.days.slice(0, 7).map((d) => parseDay(d).toLocaleDateString(undefined, { weekday: 'short' })));
const colorOf = (ev) => ev.color || KIND_COLORS[ev.kind] || KIND_COLORS.event;
const time = (ev) => (ev.allDay ? '' : new Date(ev.start_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }).replace(':00', '').replace(' ', '').toLowerCase());

function createOn(day) {
  if (!props.editable) return;
  const start = parseDay(day);
  start.setHours(9, 0, 0, 0);
  emit('create', { start, end: new Date(start.getTime() + 3600000) });
}
</script>

<template>
  <div class="month" :class="{ compact }">
    <div class="m-head"><span v-for="n in dayNames" :key="n">{{ n }}</span></div>
    <div class="m-body" :style="{ '--weeks': weeks.length }">
      <div v-for="(w, wi) in weeks" :key="w[0]" class="m-week">
        <div v-for="(d, di) in w" :key="d" class="m-day" :class="{ out: parseDay(d).getMonth() !== month, today: d === t, past: d < t }"
          :style="{ '--i': wi * 7 + di }" @click="emit('pick-day', d)">
          <span class="m-num">{{ parseDay(d).getDate() }}</span>
          <button v-if="editable && !compact" class="m-add" title="Add event" @click.stop="createOn(d)">+</button>
          <template v-if="compact">
            <div class="dots"><span v-for="ev in (byDay[d] || []).slice(0, 4)" :key="ev.id" class="dot" :style="{ background: colorOf(ev) }"></span></div>
          </template>
          <template v-else>
            <button v-for="ev in (byDay[d] || []).slice(0, MAX)" :key="ev.id" class="m-ev" :class="{ busy: ev.busy, solid: ev.allDay }" :style="{ '--c': colorOf(ev) }"
              :title="ev.title" @click.stop="ev.allDay ? emit('pick-day', d) : emit('edit', ev)">
              <span class="m-dot"></span><span v-if="time(ev)" class="m-time">{{ time(ev) }}</span><span class="m-title">{{ ev.title }}</span><Repeat v-if="ev.recurring || ev.series_id" :size="10" class="m-rep" />
            </button>
            <button v-if="(byDay[d] || []).length > MAX" class="m-more" @click.stop="emit('pick-day', d)">+{{ byDay[d].length - MAX }} more</button>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.month { display: flex; flex-direction: column; height: 100%; user-select: none; }
.m-head { display: grid; grid-template-columns: repeat(7, 1fr); padding: 0 4px 8px; border-bottom: 1px solid var(--border); }
.m-head span { text-align: center; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-3); }
.m-body { flex: 1; display: grid; grid-template-rows: repeat(var(--weeks), minmax(0, 1fr)); min-height: 0; }
.m-week { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); border-bottom: 1px solid var(--border); min-height: 0; }
.m-week:last-child { border-bottom: none; }
.m-day { position: relative; display: flex; flex-direction: column; gap: 2px; padding: 6px 5px; min-width: 0; min-height: 0; overflow: hidden; border-left: 1px solid var(--border); cursor: pointer; transition: background 0.2s; animation: cell-in 0.4s var(--ease-out) both; animation-delay: calc(var(--i) * 8ms); }
.m-day:first-child { border-left: none; }
.m-day:hover { background: var(--surface-2); }
.m-day.out { background: color-mix(in srgb, var(--surface-2) 45%, transparent); }
.m-day.out .m-num { color: var(--text-3); }
.m-num { align-self: flex-start; min-width: 24px; height: 24px; padding: 0 5px; display: grid; place-items: center; border-radius: 99px; font-size: 12.5px; font-weight: 600; margin-bottom: 2px; }
.m-day.today .m-num { background: var(--primary); color: var(--on-primary); }
.m-add { position: absolute; top: 5px; right: 5px; width: 22px; height: 22px; border-radius: 6px; border: 1px solid var(--border); background: var(--surface); color: var(--text-2); font-size: 15px; line-height: 1; cursor: pointer; opacity: 0; transition: opacity 0.15s, transform 0.25s var(--ease-spring); }
.m-day:hover .m-add { opacity: 1; }
.m-add:hover { transform: scale(1.1); color: var(--text); }
.m-ev { display: flex; align-items: center; gap: 5px; width: 100%; min-width: 0; padding: 2px 5px; border: none; border-radius: 5px; background: none; font-size: 12px; text-align: left; cursor: pointer; color: var(--text); transition: background 0.15s; }
.m-ev:hover { background: color-mix(in srgb, var(--c) 14%, transparent); }
.m-ev.solid { background: color-mix(in srgb, var(--c) 14%, var(--surface)); }
.m-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--c); flex: none; }
.m-time { color: var(--text-3); font-size: 11px; flex: none; }
.m-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 550; }
.m-day.past .m-ev { opacity: 0.65; }
.m-more { border: none; background: none; padding: 1px 5px; text-align: left; font-size: 11.5px; font-weight: 600; color: var(--text-2); cursor: pointer; }
.m-more:hover { text-decoration: underline; }
.dots { display: flex; flex-wrap: wrap; gap: 3px; justify-content: center; }
.dot { width: 6px; height: 6px; border-radius: 50%; }
.compact .m-day { align-items: center; padding: 4px 2px; }
.compact .m-num { align-self: center; }
@keyframes cell-in { from { opacity: 0; transform: translateY(6px); } }
.m-rep { flex-shrink: 0; opacity: 0.55; margin-left: auto; }
</style>
