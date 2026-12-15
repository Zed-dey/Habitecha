<script setup>
import { ref, watch, nextTick } from 'vue';
import { Trash2, X, Plus, Timer } from 'lucide-vue-next';
import { useRouter } from 'vue-router';
import CheckBox from './CheckBox.vue';
import { subId, splitItems } from '../lib/subtasks.js';
import Modal from './Modal.vue';
import { useData } from '../stores/data.js';
import { useApp } from '../stores/app.js';

const props = defineProps({ open: Boolean, task: Object });
const emit = defineEmits(['close']);
const data = useData();
const app = useApp();
const router = useRouter();
function startFocus() {
  emit('close');
  router.push({ path: '/focus', query: { task: props.task.id } });
}
const form = ref({});
const saving = ref(false);
const newItem = ref('');
const itemInput = ref(null);

function addItems(text) {
  const titles = splitItems(text);
  if (!titles.length) return;
  form.value.subtasks.push(...titles.map((title) => ({ id: subId(), title, done: false })));
  newItem.value = '';
  nextTick(() => itemInput.value?.focus());
}
function onPaste(e) {
  const text = e.clipboardData?.getData('text') || '';
  if (/\r?\n/.test(text.trim())) {
    e.preventDefault();
    addItems(newItem.value + text);
  }
}
const removeItem = (i) => form.value.subtasks.splice(i, 1);

watch(() => props.open, (o) => {
  if (o) {
    const t = props.task || {};
    form.value = {
      title: t.title || '', notes: t.notes || '', due_date: t.due_date || '', due_time: t.due_time?.slice(0, 5) || '',
      estimate_min: t.estimate_min || '', goal_id: t.goal_id || '', priority: t.priority || 0,
      subtasks: (t.subtasks || []).map((x) => ({ ...x })),
    };
    newItem.value = '';
  }
});

async function remove() {
  const t = props.task;
  try {
    await data.remove('tasks', t.id);
    emit('close');
    app.toast(`Deleted “${t.title}”`, 'info', {
      action: { label: 'Undo', run: () => data.create('tasks', { title: t.title, notes: t.notes, due_date: t.due_date, due_time: t.due_time, estimate_min: t.estimate_min, goal_id: t.goal_id, priority: t.priority, top3_date: t.top3_date, subtasks: t.subtasks }) },
    });
  } catch (e) {
    app.error(e);
  }
}
async function save() {
  if (!form.value.title.trim()) return;
  saving.value = true;
  if (newItem.value.trim()) addItems(newItem.value);
  const body = { ...form.value, subtasks: form.value.subtasks.filter((x) => x.title.trim()), estimate_min: form.value.estimate_min ? Number(form.value.estimate_min) : null, priority: Number(form.value.priority) };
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
    <div class="field">
      <label>Subtasks <span class="faint">(optional, e.g. a shopping list)</span></label>
      <div class="subs">
        <div v-for="(it, i) in form.subtasks" :key="it.id" class="sub" :class="{ done: it.done }">
          <CheckBox :checked="it.done" :size="20" @toggle="it.done = !it.done" />
          <input class="sub-input" v-model="it.title" :aria-label="`Subtask ${i + 1}`" @keydown.enter.prevent="nextTick(() => itemInput?.focus())" />
          <button class="btn icon sm ghost" :aria-label="`Remove ${it.title}`" @click="removeItem(i)"><X :size="14" /></button>
        </div>
        <div class="sub add">
          <Plus :size="16" class="faint" />
          <input ref="itemInput" class="sub-input" v-model="newItem" placeholder="Add an item… (paste a list to add many)" @keydown.enter.prevent="addItems(newItem)" @paste="onPaste" />
        </div>
      </div>
      <div v-if="form.subtasks?.length" class="tiny faint" style="margin-top: 4px">{{ form.subtasks.filter((x) => x.done).length }}/{{ form.subtasks.length }} done · XP is earned when you complete the task itself.</div>
    </div>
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
      <button v-if="task?.id" class="btn icon danger trash" :title="'Delete task'" aria-label="Delete task" @click="remove"><Trash2 :size="18" /></button><button v-if="task?.id && !task.done" class="btn icon ghost" title="Start a focus session" aria-label="Start a focus session" @click="startFocus"><Timer :size="18" /></button><span class="spacer"></span>
      <button class="btn ghost" @click="emit('close')">Cancel</button>
      <button class="btn primary" :disabled="saving || !form.title?.trim()" @click="save">{{ task?.id ? 'Save' : 'Add task' }}</button>
    </template>
  </Modal>
</template>

<style scoped>
.subs { display: flex; flex-direction: column; border: 1px solid var(--border); border-radius: 12px; padding: 4px 6px; background: var(--surface); max-height: 260px; overflow-y: auto; }
.sub { display: flex; align-items: center; gap: 8px; padding: 2px 2px; min-height: 38px; }
.sub + .sub { border-top: 1px solid var(--border); }
.sub-input { flex: 1; min-width: 0; border: none; background: transparent; font: inherit; color: var(--text); padding: 6px 0; outline: none; }
.sub.done .sub-input { color: var(--text-3); text-decoration: line-through; }
.sub.add { padding-left: 2px; }
</style>
