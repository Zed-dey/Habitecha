<script setup>
import { ref, watch, computed } from 'vue';
import Modal from './Modal.vue';
import { useData } from '../stores/data.js';
import { useApp } from '../stores/app.js';
import { localDate } from '../lib/date.js';

const props = defineProps({ open: Boolean, event: Object });
const emit = defineEmits(['close']);
const data = useData();
const app = useApp();
const form = ref({});
const pad = (n) => String(n).padStart(2, '0');
const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const readonly = computed(() => props.event?.source && props.event.source !== 'local');

watch(() => props.open, (o) => {
  if (!o) return;
  const e = props.event || {};
  const s = new Date(e.start_at || Date.now());
  const en = new Date(e.end_at || s.getTime() + 3600000);
  form.value = { title: e.title || '', day: localDate(s), start: hm(s), end: hm(en), kind: e.kind || 'event', task_id: e.task_id || '', is_private: Boolean(e.is_private), notes: e.notes || '' };
});

function toIso(day, t) {
  const [y, m, d] = day.split('-').map(Number);
  const [h, mi] = t.split(':').map(Number);
  return new Date(y, m - 1, d, h, mi).toISOString();
}
async function save() {
  const f = form.value;
  if (!f.title.trim()) return;
  let start = toIso(f.day, f.start);
  let end = toIso(f.day, f.end);
  if (end <= start) end = new Date(new Date(start).getTime() + 30 * 60000).toISOString();
  const body = { title: f.title, start_at: start, end_at: end, kind: f.kind, task_id: f.task_id || null, is_private: f.is_private, notes: f.notes };
  try {
    if (props.event?.id) await data.update('events', props.event.id, body);
    else await data.create('events', body);
    emit('close');
  } catch (e) {
    app.error(e);
  }
}
async function remove() {
  try {
    await data.remove('events', props.event.id);
    emit('close');
  } catch (e) {
    app.error(e);
  }
}
</script>
<template>
  <Modal :open="open" :title="event?.id ? 'Edit event' : 'New event'" @close="emit('close')">
    <p v-if="readonly" class="small muted">Imported from {{ event.source === 'ics' ? 'your calendar feed' : event.source }}. Changes here are local and may be overwritten on the next sync.</p>
    <div class="field"><label>Title</label><input class="input" v-model="form.title" placeholder="Event name" @keydown.enter="save" /></div>
    <div class="grid-3">
      <div class="field"><label>Day</label><input class="input" type="date" v-model="form.day" /></div>
      <div class="field"><label>Start</label><input class="input" type="time" v-model="form.start" /></div>
      <div class="field"><label>End</label><input class="input" type="time" v-model="form.end" /></div>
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
      <button v-if="event?.id" class="btn danger" @click="remove">Delete</button>
      <span class="spacer"></span>
      <button class="btn ghost" @click="emit('close')">Cancel</button>
      <button class="btn primary" @click="save">Save</button>
    </template>
  </Modal>
</template>
