<script setup>
import { ref, watch } from 'vue';
import { Trash2 } from 'lucide-vue-next';
import Modal from './Modal.vue';
import { useData } from '../stores/data.js';
import { useApp } from '../stores/app.js';

const props = defineProps({ open: Boolean, task: Object });
const emit = defineEmits(['close']);
const data = useData();
const app = useApp();
const form = ref({});
const saving = ref(false);

watch(() => props.open, (o) => {
  if (o) {
    const t = props.task || {};
    form.value = {
      title: t.title || '', notes: t.notes || '', due_date: t.due_date || '', due_time: t.due_time?.slice(0, 5) || '',
      estimate_min: t.estimate_min || '', goal_id: t.goal_id || '', priority: t.priority || 0,
    };
  }
});

async function remove() {
  const t = props.task;
  try {
    await data.remove('tasks', t.id);
    emit('close');
    app.toast(`Deleted “${t.title}”`, 'info', {
      action: { label: 'Undo', run: () => data.create('tasks', { title: t.title, notes: t.notes, due_date: t.due_date, due_time: t.due_time, estimate_min: t.estimate_min, goal_id: t.goal_id, priority: t.priority, top3_date: t.top3_date }) },
    });
  } catch (e) {
    app.error(e);
  }
}
async function save() {
  if (!form.value.title.trim()) return;
  saving.value = true;
  const body = { ...form.value, estimate_min: form.value.estimate_min ? Number(form.value.estimate_min) : null, priority: Number(form.value.priority) };
  try {
    if (props.task?.id) await data.update('tasks', props.task.id, body);
    else await data.create('tasks', body);
    emit('close');
  } catch (e) {
    app.error(e);
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <Modal :open="open" :title="task?.id ? 'Edit task' : 'New task'" @close="emit('close')">
    <div class="field"><label>Title</label><input class="input" v-model="form.title" placeholder="What needs doing?" @keydown.enter="save" autofocus /></div>
    <div class="grid-2">
      <div class="field"><label>Due date</label><input class="input" type="date" v-model="form.due_date" /></div>
      <div class="field"><label>Time</label><input class="input" type="time" v-model="form.due_time" /></div>
    </div>
    <div class="grid-2">
      <div class="field"><label>Estimate (minutes)</label><input class="input" type="number" min="0" step="5" v-model="form.estimate_min" placeholder="30" /></div>
      <div class="field">
        <label>Priority</label>
        <select class="select" v-model="form.priority"><option :value="0">None</option><option :value="1">Low</option><option :value="2">Medium</option><option :value="3">High</option></select>
      </div>
    </div>
    <div class="field">
      <label>Goal</label>
      <select class="select" v-model="form.goal_id"><option value="">No goal</option><option v-for="g in data.goals" :key="g.id" :value="g.id">{{ g.title }}</option></select>
    </div>
    <div class="field"><label>Notes</label><textarea class="textarea" v-model="form.notes" placeholder="Links, details, anything useful"></textarea></div>
    <template #footer>
      <button v-if="task?.id" class="btn icon danger trash" :title="'Delete task'" aria-label="Delete task" @click="remove"><Trash2 :size="18" /></button><span class="spacer"></span>
      <button class="btn ghost" @click="emit('close')">Cancel</button>
      <button class="btn primary" :disabled="saving || !form.title?.trim()" @click="save">{{ task?.id ? 'Save' : 'Add task' }}</button>
    </template>
  </Modal>
</template>
