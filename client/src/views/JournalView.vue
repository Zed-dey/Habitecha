<script setup>
import { ref, computed, onMounted } from 'vue';
import { Feather, Trash2, Search, Pencil, Check, X } from 'lucide-vue-next';
import { useApp } from '../stores/app.js';
import { useData } from '../stores/data.js';
import { today, fmtDay, relDay, fmtTime } from '../lib/date.js';

const app = useApp();
const data = useData();
const t = today();
onMounted(() => data.ensure('journal'));

const PROMPTS = [
  'What made you smile today?', 'What did you learn?', 'What drained your energy?', 'One thing you are grateful for…',
  'What would make tomorrow great?', 'What are you proud of this week?', 'What is on your mind right now?',
];
const prompt = ref(PROMPTS[new Date().getDate() % PROMPTS.length]);
const shuffle = () => (prompt.value = PROMPTS[(PROMPTS.indexOf(prompt.value) + 1) % PROMPTS.length]);
const body = ref('');
const saving = ref(false);
async function save() {
  if (!body.value.trim()) return;
  saving.value = true;
  try {
    await data.create('journal', { day: t, body: body.value.trim() });
    body.value = '';
    app.toast('Saved to your journal · +5 XP', 'success', { icon: '📓' });
  } catch (e) { app.error(e); } finally { saving.value = false; }
}
const q = ref('');
const grouped = computed(() => {
  const s = q.value.toLowerCase();
  const list = [...data.journal].filter((j) => !s || j.body.toLowerCase().includes(s)).sort((a, b) => (b.day + b.created_at).localeCompare(a.day + a.created_at));
  const g = [];
  for (const j of list) {
    const last = g[g.length - 1];
    if (last?.day === j.day) last.items.push(j);
    else g.push({ day: j.day, items: [j] });
  }
  return g;
});
const editingId = ref(null);
const editBody = ref('');
function startEdit(j) { editingId.value = j.id; editBody.value = j.body; }
async function saveEdit(j) {
  try { await data.update('journal', j.id, { body: editBody.value }); editingId.value = null; } catch (e) { app.error(e); }
}
async function remove(j) {
  try {
    await data.remove('journal', j.id);
    app.toast('Entry deleted', 'info', { action: { label: 'Undo', run: () => data.create('journal', { day: j.day, body: j.body }) } });
  } catch (e) { app.error(e); }
}
const words = computed(() => body.value.trim().split(/\s+/).filter(Boolean).length);
</script>

<template>
  <div class="page journal-page">
    <header class="page-head">
      <div><div class="eyebrow">{{ data.journal.length }} entries</div><h1>Journal</h1></div>
    </header>

    <section class="card composer">
      <button class="prompt" @click="shuffle" title="Another prompt"><Feather :size="16" /> <Transition name="fade" mode="out-in"><span :key="prompt">{{ prompt }}</span></Transition></button>
      <textarea class="paper" v-model="body" placeholder="Start writing…" @keydown.meta.enter="save" @keydown.ctrl.enter="save"></textarea>
      <div class="row">
        <span class="tiny faint">{{ words }} word{{ words === 1 ? '' : 's' }} · ⌘↵ to save</span>
        <span class="spacer"></span>
        <button class="btn primary" :disabled="!body.trim() || saving" @click="save">Save entry</button>
      </div>
    </section>

    <div class="search"><Search :size="16" /><input v-model="q" placeholder="Search your journal" /></div>

    <TransitionGroup name="list" tag="div" class="timeline">
      <section v-for="g in grouped" :key="g.day" class="day-group">
        <div class="day-label"><span class="dot"></span><span class="bold">{{ relDay(g.day) }}</span><span class="tiny faint">{{ fmtDay(g.day, { weekday: 'long', month: 'long', day: 'numeric' }) }}</span></div>
        <TransitionGroup name="list" tag="div" class="col entries">
          <article v-for="j in g.items" :key="j.id" class="card entry">
            <template v-if="editingId === j.id">
              <textarea class="textarea" v-model="editBody"></textarea>
              <div class="row" style="justify-content: flex-end; margin-top: 8px"><button class="btn sm ghost" @click="editingId = null"><X :size="14" /></button><button class="btn sm primary" @click="saveEdit(j)"><Check :size="14" /> Save</button></div>
            </template>
            <template v-else>
              <p class="entry-body">{{ j.body }}</p>
              <div class="row entry-foot">
                <span class="tiny faint">{{ fmtTime(j.created_at) }}</span><span class="spacer"></span>
                <button class="btn icon sm ghost" @click="startEdit(j)"><Pencil :size="14" /></button>
                <button class="btn icon sm ghost danger" @click="remove(j)"><Trash2 :size="14" /></button>
              </div>
            </template>
          </article>
        </TransitionGroup>
      </section>
    </TransitionGroup>
    <div v-if="!grouped.length" class="empty"><span class="emoji">📓</span><h3>{{ q ? 'No matching entries' : 'Your story starts here' }}</h3><p class="small">A sentence a day adds up.</p></div>
  </div>
</template>

<style scoped>
.journal-page { max-width: 820px; }
.composer { display: flex; flex-direction: column; gap: 12px; margin-bottom: 22px; }
.prompt { display: flex; align-items: center; gap: 8px; align-self: flex-start; border: none; background: var(--primary-soft); color: var(--primary); padding: 7px 12px; border-radius: 99px; font-weight: 650; font-size: 13.5px; cursor: pointer; transition: transform 0.3s var(--ease-spring); }
.prompt:hover { transform: scale(1.03); }
.paper { min-height: 150px; border: none; outline: none; resize: vertical; background: repeating-linear-gradient(transparent 0 31px, var(--border) 31px 32px); line-height: 32px; font-size: 16px; padding: 0 2px; }
.search { display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-radius: 12px; background: var(--surface); border: 1px solid var(--border); color: var(--text-3); margin-bottom: 20px; }
.search input { border: none; outline: none; background: none; flex: 1; color: var(--text); }
.timeline { position: relative; display: flex; flex-direction: column; gap: 22px; }
.timeline::before { content: ''; position: absolute; left: 5px; top: 8px; bottom: 0; width: 2px; background: var(--border); }
.day-group { position: relative; padding-left: 26px; }
.day-label { display: flex; align-items: baseline; gap: 10px; margin-bottom: 10px; }
.dot { position: absolute; left: 0; top: 5px; width: 12px; height: 12px; border-radius: 50%; background: var(--text-3); box-shadow: 0 0 0 4px var(--bg); }
.entries { position: relative; gap: 10px; }
.entry { padding: 16px 18px; }
.entry-body { white-space: pre-wrap; line-height: 1.65; }
.entry-foot { margin-top: 8px; gap: 2px; }
.entry-foot .btn { opacity: 0; transition: opacity 0.2s; }
.entry:hover .entry-foot .btn { opacity: 1; }
@media (hover: none) { .entry-foot .btn { opacity: 1; } }
</style>
