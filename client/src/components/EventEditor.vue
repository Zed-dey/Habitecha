<script setup>
import { ref, watch, computed } from 'vue';
import { Repeat, PauseCircle, PlayCircle, Plus, Trash2 } from 'lucide-vue-next';
import Modal from './Modal.vue';
import { useData } from '../stores/data.js';
import { useApp } from '../stores/app.js';
import { localDate, addDays } from '../lib/date.js';
import { WEEKDAYS, weekdayOrder, weekdayOf, describeRepeat, localZone, shortDay } from '../lib/repeat.js';
import { askScope } from '../lib/scope.js';

const props = defineProps({ open: Boolean, event: Object });
const emit = defineEmits(['close']);
const data = useData();
const app = useApp();
const form = ref({});
const pad = (n) => String(n).padStart(2, '0');
const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const readonly = computed(() => props.event?.source && props.event.source !== 'local');

// An occurrence of a repeating event, the series itself (opened from the
// "Repeating" list), or one occurrence that was edited on its own.
const isOccurrence = computed(() => Boolean(props.event?.recurring));
const isSeries = computed(() => Boolean(props.event?.id && props.event.repeat && !props.event.recurring));
const isException = computed(() => Boolean(props.event?.series_id && !props.event.recurring));
const seriesId = computed(() => (isOccurrence.value ? props.event.series_id : isSeries.value ? props.event.id : null));
const canRepeat = computed(() => !readonly.value && !isException.value);

watch(() => props.open, (o) => {
  if (!o) return;
  const e = props.event || {};
  const s = new Date(e.start_at || Date.now());
  const en = new Date(e.end_at || s.getTime() + 3600000);
  const day = localDate(s);
  const r = e.repeat;
  form.value = {
    title: e.title || '', day, start: hm(s), end: hm(en), kind: e.kind || 'event', task_id: e.task_id || '', is_private: Boolean(e.is_private), notes: e.notes || '',
    freq: r?.freq || 'none', days: r?.days ? [...r.days] : [weekdayOf(day)], interval: r?.interval || 1, until: r?.until || '',
  };
  pauseOpen.value = false;
});
// Picking a different day for a new weekly event starts with that weekday ticked.
watch(() => form.value.day, (d, old) => {
  if (!old || !d || form.value.freq !== 'weekly' || isOccurrence.value) return;
  if (form.value.days.length === 1 && form.value.days[0] === weekdayOf(old)) form.value.days = [weekdayOf(d)];
});

function toggleDay(i) {
  const d = form.value.days;
  if (d.includes(i) && d.length === 1) return;
  form.value.days = d.includes(i) ? d.filter((x) => x !== i) : [...d, i].sort();
}
const repeatRule = computed(() => {
  const f = form.value;
  if (f.freq === 'none') return null;
  return { freq: f.freq, interval: Math.max(1, +f.interval || 1), ...(f.freq === 'weekly' ? { days: [...f.days].sort() } : {}), until: f.until || null };
});
const summary = computed(() => describeRepeat(repeatRule.value, form.value.day));
const sameRule = (a, b) => JSON.stringify(a ? [a.freq, a.interval || 1, a.freq === 'weekly' ? [...(a.days || [])].sort() : null, a.until || null] : null)
  === JSON.stringify(b ? [b.freq, b.interval || 1, b.freq === 'weekly' ? [...(b.days || [])].sort() : null, b.until || null] : null);

function toIso(day, t) {
  const [y, m, d] = day.split('-').map(Number);
  const [h, mi] = t.split(':').map(Number);
  return new Date(y, m - 1, d, h, mi).toISOString();
}
async function save() {
  const f = form.value;
  if (!f.title.trim()) return;
  const start = toIso(f.day, f.start);
  let end = toIso(f.day, f.end);
  // An end time before the start means it runs past midnight.
  if (end === start) end = new Date(new Date(start).getTime() + 30 * 60000).toISOString();
  else if (end < start) end = new Date(new Date(end).getTime() + 86400000).toISOString();
  const base = { title: f.title, start_at: start, end_at: end, kind: f.kind, task_id: f.task_id || null, is_private: f.is_private, notes: f.notes };
  try {
    if (isOccurrence.value) {
      const ruleChanged = !sameRule(repeatRule.value, props.event.repeat);
      const scope = await askScope('edit', { allowOne: !ruleChanged });
      if (!scope) return;
      await data.saveOccurrence(props.event, scope, scope === 'one' ? base : { ...base, repeat: repeatRule.value });
    } else if (props.event?.id) {
      const body = isException.value || readonly.value ? base : { ...base, repeat: repeatRule.value, ...(repeatRule.value ? { tz: props.event.tz || localZone() } : {}) };
      await data.update('events', props.event.id, body);
    } else {
      await data.create('events', { ...base, repeat: repeatRule.value, ...(repeatRule.value ? { tz: localZone() } : {}) });
    }
    if (repeatRule.value && !props.event?.id) app.toast(`Repeating: ${summary.value}`, 'success', { icon: '🔁' });
    emit('close');
  } catch (e) {
    app.error(e);
  }
}
async function remove() {
  try {
    if (isOccurrence.value) {
      const scope = await askScope('delete');
      if (!scope) return;
      await data.deleteOccurrence(props.event, scope);
    } else {
      await data.remove('events', props.event.id);
      if (isSeries.value) await data.reloadEvents();
    }
    emit('close');
  } catch (e) {
    app.error(e);
  }
}

// ---------- Pauses (leave, holidays) ----------
const pauses = computed(() => data.series.find((x) => x.id === seriesId.value)?.pauses || props.event?.pauses || []);
const pauseOpen = ref(false);
const pauseForm = ref({});
function openPause() {
  const from = isOccurrence.value ? props.event.occurrence : localDate();
  pauseForm.value = { from_day: from, to_day: addDays(from, 6), note: '' };
  pauseOpen.value = true;
}
async function addPause() {
  const p = pauseForm.value;
  if (!p.from_day || !p.to_day) return;
  try {
    await data.addPause(seriesId.value, p);
    app.toast(`Paused ${shortDay(p.from_day)} – ${shortDay(p.to_day)}`, 'success', { icon: '⏸️' });
    // The occurrence being edited may now be paused; nothing left to edit here.
    if (isOccurrence.value && props.event.occurrence >= p.from_day && props.event.occurrence <= p.to_day) emit('close');
    pauseOpen.value = false;
  } catch (e) {
    app.error(e);
  }
}
async function resume(p) {
  try {
    await data.removePause(seriesId.value, p.id);
    app.toast('Pause removed', 'success');
  } catch (e) {
    app.error(e);
  }
}
const today = localDate();
</script>
<template>
  <Modal :open="open" :title="event?.id ? (isSeries ? 'Edit repeating event' : 'Edit event') : 'New event'" @close="emit('close')">
    <p v-if="readonly" class="small muted">Imported from {{ event.source === 'ics' ? 'your calendar feed' : event.source }}. Changes here are local and may be overwritten on the next sync.</p>
    <p v-if="isException" class="small muted"><Repeat :size="13" style="vertical-align: -2px" /> This day was changed on its own, so it no longer follows its repeating event.</p>
    <div class="field"><label>Title</label><input class="input" v-model="form.title" placeholder="Event name" @keydown.enter="save" /></div>
    <div class="grid-3">
      <div class="field"><label>{{ isSeries ? 'Starts' : 'Day' }}</label><input class="input" type="date" v-model="form.day" /></div>
      <div class="field"><label>Start</label><input class="input" type="time" v-model="form.start" /></div>
      <div class="field"><label>End</label><input class="input" type="time" v-model="form.end" /></div>
    </div>

    <div v-if="canRepeat" class="field repeat">
      <label>Repeat</label>
      <select class="select" v-model="form.freq">
        <option value="none">Does not repeat</option>
        <option value="daily">Every day</option>
        <option value="weekly">Every week</option>
        <option value="monthly">Every month</option>
      </select>
      <Transition name="collapse">
        <div v-if="form.freq !== 'none'" class="repeat-more">
          <div v-if="form.freq === 'weekly'" class="days">
            <button v-for="i in weekdayOrder()" :key="i" type="button" class="day" :class="{ active: form.days.includes(i) }" @click="toggleDay(i)">{{ WEEKDAYS[i] }}</button>
          </div>
          <div class="row ends">
            <span class="small muted">Every</span>
            <input class="input interval" type="number" min="1" max="52" v-model.number="form.interval" />
            <span class="small muted">{{ form.freq === 'daily' ? 'day' : form.freq === 'weekly' ? 'week' : 'month' }}{{ form.interval > 1 ? 's' : '' }}</span>
            <span class="spacer"></span>
            <span class="small muted">Ends</span>
            <input class="input until" type="date" v-model="form.until" :min="form.day" />
            <button v-if="form.until" class="btn ghost sm" type="button" @click="form.until = ''">Never</button>
          </div>
          <div class="tiny summary"><Repeat :size="12" /> {{ summary }}</div>
        </div>
      </Transition>
    </div>

    <div v-if="seriesId" class="field pauses">
      <label>Pauses <span class="faint">(leave, holidays)</span></label>
      <div v-for="p in pauses" :key="p.id" class="pause" :class="{ now: p.from_day <= today && p.to_day >= today, past: p.to_day < today }">
        <PauseCircle :size="16" />
        <span class="spacer small"><b>{{ shortDay(p.from_day) }} – {{ shortDay(p.to_day) }}</b><span v-if="p.note" class="faint"> · {{ p.note }}</span></span>
        <button class="btn ghost sm" type="button" @click="resume(p)"><PlayCircle :size="14" /> {{ p.to_day < today ? 'Remove' : 'Resume' }}</button>
      </div>
      <Transition name="collapse" mode="out-in">
        <div v-if="pauseOpen" class="pause-form">
          <div class="grid-2">
            <div class="field"><label>From</label><input class="input" type="date" v-model="pauseForm.from_day" /></div>
            <div class="field"><label>Until (including)</label><input class="input" type="date" v-model="pauseForm.to_day" :min="pauseForm.from_day" /></div>
          </div>
          <div class="row" style="gap: 8px">
            <input class="input" v-model="pauseForm.note" placeholder="Reason, e.g. Annual leave (optional)" @keydown.enter="addPause" />
            <button class="btn ghost sm" type="button" @click="pauseOpen = false">Cancel</button>
            <button class="btn primary sm" type="button" @click="addPause">Pause</button>
          </div>
        </div>
        <button v-else class="btn soft sm add-pause" type="button" @click="openPause"><Plus :size="14" /> Pause for a while</button>
      </Transition>
    </div>

    <div class="grid-2">
      <div class="field">
        <label>Type</label>
        <select class="select" v-model="form.kind"><option value="event">Event</option><option value="block">Time block</option><option value="workout">Workout</option><option value="focus">Focus</option></select>
      </div>
      <div class="field">
        <label>Linked task</label>
        <select class="select" v-model="form.task_id"><option value="">None</option><option v-for="t in data.openTasks" :key="t.id" :value="t.id">{{ t.title }}</option></select>
      </div>
    </div>
    <div class="row"><button class="switch" :class="{ on: form.is_private }" @click="form.is_private = !form.is_private"></button><span class="small">Private: never shown on group calendars</span></div>
    <div class="field"><label>Notes</label><textarea class="textarea" v-model="form.notes" placeholder="Agenda, location, links"></textarea></div>
    <template #footer>
      <button v-if="event?.id" class="btn icon danger trash" :title="'Delete event'" aria-label="Delete event" @click="remove"><Trash2 :size="18" /></button><span class="spacer"></span>
      <button class="btn ghost" @click="emit('close')">Cancel</button>
      <button class="btn primary" @click="save">Save</button>
    </template>
  </Modal>
</template>

<style scoped>
.repeat-more { display: flex; flex-direction: column; gap: 10px; margin-top: 10px; overflow: hidden; }
.days { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; }
.day { padding: 7px 0; border-radius: 8px; border: 1px solid var(--border); background: var(--surface); font-weight: 600; font-size: 12px; cursor: pointer; transition: all 0.2s; }
.day:hover { border-color: var(--border-strong); }
.day.active { background: var(--primary); border-color: var(--primary); color: var(--on-primary); }
.ends { gap: 8px; flex-wrap: wrap; }
.interval { width: 64px; padding: 6px 8px; }
.until { width: 150px; padding: 6px 8px; }
.summary { display: flex; align-items: center; gap: 6px; color: var(--text-2); font-weight: 600; }
.pause { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 10px; background: var(--surface-2); margin-bottom: 6px; color: var(--text-2); }
.pause.now { background: color-mix(in srgb, var(--amber) 12%, var(--surface)); color: var(--amber); }
.pause.past { opacity: 0.6; }
.pause .spacer { color: var(--text); }
.pause-form { display: flex; flex-direction: column; gap: 8px; padding: 12px; border: 1px dashed var(--border-strong); border-radius: 12px; overflow: hidden; }
.pause-form .field { margin: 0; }
.add-pause { align-self: flex-start; }
</style>
