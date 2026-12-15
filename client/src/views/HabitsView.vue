<script setup>
import { isMobile } from '../lib/mobile.js';
import { ref, computed } from 'vue';
import { Plus, Flame, Trophy, MoreHorizontal, Archive, Trash2, Pencil, ShieldCheck } from 'lucide-vue-next';
import { useApp } from '../stores/app.js';
import { useData } from '../stores/data.js';
import { today, addDays, range, parseDay } from '../lib/date.js';
import { habitStreak, bestStreak, dueToday, completionRate, frequencyLabel } from '../lib/streak.js';
import { weekdayOrder } from '../lib/repeat.js';
import { weekStart } from '../lib/date.js';
import { confettiFrom } from '../lib/confetti.js';
import Modal from '../components/Modal.vue';
import ProgressRing from '../components/ProgressRing.vue';

const app = useApp();
const data = useData();
const t = today();
// Phones show one week with bigger dots to tap; wider screens show two weeks.
const days = computed(() => range(addDays(t, isMobile.value ? -6 : -13), t));
const heatDays = computed(() => range(addDays(t, -83), t));

const EMOJIS = ['✨', '🧘', '📚', '🏃', '💧', '🥗', '🎸', '✍️', '🧠', '🛏️', '📵', '🌿', '🧹', '💊', '🙏', '🎨', '🚴', '☀️', '🦷', '💪'];
const COLORS = ['#4f9a6e', '#7069c9', '#c2667f', '#c98a2e', '#3f8f9c', '#c4544d', '#8a74c4', '#4a9a8c'];

const modalOpen = ref(false);
const form = ref({});
const editingId = ref(null);
function openNew() {
  editingId.value = null;
  form.value = { title: '', icon: '✨', color: COLORS[data.habits.length % COLORS.length], goal_id: '', per_week: 7, days: [] };
  modalOpen.value = true;
}
function openEdit(h) {
  editingId.value = h.id;
  form.value = { title: h.title, icon: h.icon, color: h.color, goal_id: h.goal_id || '', per_week: h.per_week || 7, days: [...(h.days || [])] };
  modalOpen.value = true;
  menu.value = null;
}
async function save() {
  if (!form.value.title.trim()) return;
  try {
    if (editingId.value) {
      // Only send the frequency when it changed: changing it restarts missed-day tracking.
      const h = data.habits.find((x) => x.id === editingId.value);
      const body = { ...form.value };
      const sameDays = JSON.stringify([...(h?.days || [])].sort()) === JSON.stringify([...(body.days || [])].sort());
      if (h && h.per_week === body.per_week && sameDays) {
        delete body.per_week;
        delete body.days;
      }
      await data.update('habits', editingId.value, body);
    }
    else await data.create('habits', form.value);
    modalOpen.value = false;
  } catch (e) { app.error(e); }
}
const menu = ref(null);
async function archive(h) {
  menu.value = null;
  try { await data.update('habits', h.id, { archived: !h.archived }); } catch (e) { app.error(e); }
}
async function remove(h) {
  menu.value = null;
  if (!confirm(`Delete “${h.title}” and its history?`)) return false;
  try { await data.remove('habits', h.id); return true; } catch (e) { app.error(e); return false; }
}
async function removeEditing() {
  const h = data.habits.find((x) => x.id === editingId.value);
  if (h && (await remove(h))) modalOpen.value = false;
}

const FREQS = [7, 6, 5, 4, 3, 2, 1];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
function toggleDay(i) {
  const d = form.value.days;
  form.value.days = d.includes(i) ? d.filter((x) => x !== i) : [...d, i].sort();
  if (form.value.days.length) form.value.per_week = form.value.days.length;
}
function pickFreq(n) {
  form.value.per_week = n;
  if (form.value.days.length !== n) form.value.days = [];
}
const freqHint = computed(() => {
  const f = form.value;
  if (f.days?.length && f.days.length < 7) return `Shows up on ${frequencyLabel(f.per_week, f.days)}. The streak grows each week you do it ${f.days.length === 1 ? 'once' : f.days.length + ' times'}.`;
  if (f.per_week >= 7) return 'Shows up every day.';
  return `${frequencyLabel(f.per_week)}. Shows up every day until you've done it ${f.per_week === 1 ? 'once' : f.per_week + ' times'} that week. Miss a week and the streak resets.`;
});
const info = (h) => {
  const list = data.checksByHabit[h.id] || [];
  const s = habitStreak(list, t, h.per_week, weekStart.value);
  const best = Math.max(s.streak, bestStreak(list, h.per_week, weekStart.value));
  return { ...s, best, rate: completionRate(list, t, h.per_week) };
};
const unitLabel = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'}`;

async function toggle(h, day, e) {
  try {
    const on = await data.toggleHabit(h.id, day);
    if (on) {
      const s = habitStreak(data.checksByHabit[h.id] || [], t, h.per_week, weekStart.value);
      if (s.unit === 'week' && day >= addDays(t, -6) && s.weekDone === s.target) {
        confettiFrom(e.currentTarget);
        app.toast(`Weekly target hit for ${h.title}: ${unitLabel(s.streak, 'week')} in a row.`, 'success', { icon: '🔥' });
      } else if (s.unit === 'day' && day === t && s.streak >= 3 && (s.streak % 7 === 0 || s.streak === 3)) {
        confettiFrom(e.currentTarget);
        app.toast(`${s.streak}-day streak! Keep it going.`, 'success', { icon: '🔥' });
      }
    }
  } catch (err) { app.error(err); }
}
const visible = computed(() => data.habits.filter((h) => !h.archived));
const archived = computed(() => data.habits.filter((h) => h.archived));
const showArchived = ref(false);
const dueNow = computed(() => visible.value.filter((h) => dueToday(data.checksByHabit[h.id] || [], t, h.per_week, h.days, weekStart.value)));
const todayDone = computed(() => dueNow.value.filter((h) => data.checkSet.has(`${h.id}|${t}`)).length);
const dayLetter = (d) => parseDay(d).toLocaleDateString(undefined, { weekday: 'narrow' });
// Heat map: share of check-ins on a day, relative to daily habits (weekly ones only add).
const heatLevel = (d) => {
  if (!visible.value.length) return 0;
  const n = visible.value.filter((h) => data.checkSet.has(`${h.id}|${d}`)).length;
  const base = Math.max(1, visible.value.filter((h) => (h.per_week || 7) === 7).length);
  return Math.min(4, Math.ceil((n / base) * 4));
};
</script>

<template>
  <div class="page">
    <header class="page-head">
      <div>
        <div class="eyebrow">{{ todayDone }} of {{ dueNow.length }} due today done</div>
        <h1>Habits</h1>
      </div>
      <span class="spacer"></span>
      <button class="btn primary" @click="openNew"><Plus :size="17" /> New habit</button>
    </header>

    <div class="card grace-note">
      <ShieldCheck :size="18" />
      <span class="small">Daily habits can miss one day a week without losing the streak. Weekly habits count in weeks: hit the target each week to keep it going.</span>
    </div>

    <div v-if="visible.length" class="card heat-card">
      <div class="card-title">Last 12 weeks</div>
      <div class="heat">
        <span v-for="(d, i) in heatDays" :key="d" class="cell" :class="'l' + heatLevel(d)" :style="{ '--i': i }" :title="d"></span>
      </div>
    </div>

    <TransitionGroup name="list" tag="div" class="habit-list">
      <article v-for="h in visible" :key="h.id" class="card habit" :style="{ '--c': h.color }">
        <div class="h-top">
          <button class="h-icon" :class="{ on: data.checkSet.has(`${h.id}|${t}`) }" @click="toggle(h, t, $event)" :title="data.checkSet.has(`${h.id}|${t}`) ? 'Done today' : 'Mark done today'">
            <span>{{ h.icon }}</span>
          </button>
          <div class="h-info">
            <h3>{{ h.title }}</h3>
            <div class="row small h-meta">
              <span class="streak" :class="{ hot: info(h).streak >= (info(h).unit === 'week' ? 2 : 3) }"><Flame :size="15" class="flame" /> {{ unitLabel(info(h).streak, info(h).unit) }}</span>
              <span class="faint"><Trophy :size="13" style="vertical-align: -2px" /> best {{ info(h).best }}</span>
              <span v-if="h.days?.length && h.days.length < 7" class="chip tiny">{{ frequencyLabel(h.per_week, h.days) }}</span>
              <span v-if="info(h).unit === 'week'" class="chip tiny" :class="{ mint: info(h).weekDone >= info(h).target }">{{ info(h).weekDone }}/{{ info(h).target }} this week</span>
              <span v-else-if="!h.days?.length || h.days.length === 7" class="chip tiny">Every day</span>
              <span v-if="info(h).graceUsed" class="chip mint tiny" :title="info(h).unit === 'week' ? 'A missed week was forgiven' : 'A missed day was forgiven'">grace used</span>
              <span v-if="data.goalMap[h.goal_id]" class="chip tiny">{{ data.goalMap[h.goal_id].title }}</span>
            </div>
          </div>
          <ProgressRing :value="info(h).rate" :size="46" :stroke="5" :gradient="[h.color, h.color]">
            <span class="tiny bold">{{ Math.round(info(h).rate * 100) }}%</span>
          </ProgressRing>
          <div class="menu-wrap">
            <button class="btn icon sm ghost" @click="menu = menu === h.id ? null : h.id"><MoreHorizontal :size="17" /></button>
            <Transition name="scale">
              <div v-if="menu === h.id" class="menu card">
                <button @click="openEdit(h)"><Pencil :size="14" /> Edit</button>
                <button @click="archive(h)"><Archive :size="14" /> Archive</button>
                <button class="danger" @click="remove(h)"><Trash2 :size="14" /> Delete</button>
              </div>
            </Transition>
          </div>
        </div>
        <div class="days" :style="{ '--n': days.length }">
          <button v-for="d in days" :key="d" class="day" :class="{ on: data.checkSet.has(`${h.id}|${d}`), today: d === t }" @click="toggle(h, d, $event)">
            <span class="dl">{{ dayLetter(d) }}</span>
            <span class="dot"></span>
          </button>
        </div>
      </article>
    </TransitionGroup>

    <div v-if="!visible.length" class="empty card">
      <span class="emoji">🌱</span>
      <h3>Small habits, big change</h3>
      <p class="small">Start with one tiny habit: every day, or just a couple of times a week.</p>
      <button class="btn primary" style="margin-top: 14px" @click="openNew"><Plus :size="16" /> Add your first habit</button>
    </div>

    <div v-if="archived.length" class="archived">
      <button class="btn ghost sm" @click="showArchived = !showArchived"><Archive :size="14" /> {{ showArchived ? 'Hide' : 'Show' }} archived ({{ archived.length }})</button>
      <Transition name="collapse">
        <div v-if="showArchived"><div class="col" style="gap: 8px; margin-top: 10px; overflow: hidden">
          <div v-for="h in archived" :key="h.id" class="card row arch-row"><span>{{ h.icon }}</span><span class="spacer">{{ h.title }}</span><button class="btn sm" @click="archive(h)">Restore</button></div>
        </div></div>
      </Transition>
    </div>

    <Modal :open="modalOpen" :title="editingId ? 'Edit habit' : 'New habit'" @close="modalOpen = false">
      <div class="preview" :style="{ '--c': form.color }"><span class="pv-icon">{{ form.icon }}</span><span class="bold">{{ form.title || 'Your habit' }}</span></div>
      <div class="field"><label>Name</label><input class="input" v-model="form.title" placeholder="e.g. Read 10 pages" @keydown.enter="save" /></div>
      <div class="field"><label>Icon</label>
        <div class="emoji-grid"><button v-for="e in EMOJIS" :key="e" class="emo" :class="{ active: form.icon === e }" @click="form.icon = e">{{ e }}</button></div>
      </div>
      <div class="field"><label>How often</label>
        <div class="freq">
          <button v-for="n in FREQS" :key="n" type="button" class="freq-opt" :class="{ active: form.per_week === n }" @click="pickFreq(n)">{{ n === 7 ? 'Daily' : n + '×' }}</button>
        </div>
      </div>
      <div class="field"><label>On which days <span class="faint">(optional)</span></label>
        <div class="freq">
          <button v-for="i in weekdayOrder()" :key="i" type="button" class="freq-opt day-opt" :class="{ active: form.days?.includes(i) }" @click="toggleDay(i)">{{ WEEKDAYS[i] }}</button>
        </div>
        <span class="tiny faint">{{ freqHint }}{{ !form.days?.length && form.per_week < 7 ? ' Pick days to have it show up only on those days.' : '' }}</span>
      </div>
      <div class="field"><label>Colour</label>
        <div class="row" style="gap: 8px"><button v-for="c in COLORS" :key="c" class="swatch" :class="{ active: form.color === c }" :style="{ background: c }" @click="form.color = c"></button></div>
      </div>
      <div class="field"><label>Goal (optional)</label>
        <select class="select" v-model="form.goal_id"><option value="">None</option><option v-for="g in data.goals" :key="g.id" :value="g.id">{{ g.title }}</option></select>
      </div>
      <template #footer><button v-if="editingId" class="btn icon danger trash" :title="'Delete habit'" aria-label="Delete habit" @click="removeEditing"><Trash2 :size="18" /></button><span class="spacer"></span><button class="btn ghost" @click="modalOpen = false">Cancel</button><button class="btn primary" :disabled="!form.title?.trim()" @click="save">{{ editingId ? 'Save' : 'Create habit' }}</button></template>
    </Modal>
  </div>
</template>

<style scoped>
.grace-note { display: flex; align-items: center; gap: 10px; padding: 12px 16px; margin-bottom: 16px; color: var(--mint); background: color-mix(in srgb, var(--mint) 8%, var(--surface)); }
.grace-note .small { color: var(--text-2); }
.heat-card { margin-bottom: 18px; }
.heat { display: grid; grid-template-rows: repeat(7, 1fr); grid-auto-flow: column; grid-auto-columns: 1fr; gap: 4px; }
.cell { aspect-ratio: 1; border-radius: 4px; background: var(--surface-2); animation: rise-in 0.4s var(--ease-out) both; animation-delay: calc(var(--i) * 6ms); max-height: 18px; }
.cell.l1 { background: color-mix(in srgb, var(--mint) 25%, var(--surface-2)); }
.cell.l2 { background: color-mix(in srgb, var(--mint) 50%, var(--surface-2)); }
.cell.l3 { background: color-mix(in srgb, var(--mint) 75%, var(--surface-2)); }
.cell.l4 { background: var(--mint); }
.habit-list { position: relative; display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px; }
.habit { padding: 18px; position: relative; }
.habit:hover { box-shadow: var(--shadow); }
.h-top { display: flex; align-items: center; gap: 14px; }
.h-icon { width: 54px; height: 54px; border-radius: 18px; border: 2px dashed color-mix(in srgb, var(--c) 50%, transparent); background: color-mix(in srgb, var(--c) 10%, var(--surface)); font-size: 26px; display: grid; place-items: center; cursor: pointer; flex: none; transition: all 0.5s var(--ease-spring); }
.h-icon:hover { transform: scale(1.08) rotate(-6deg); }
.h-icon.on { border-style: solid; border-color: var(--c); background: var(--c); box-shadow: 0 8px 20px color-mix(in srgb, var(--c) 45%, transparent); }
.h-icon.on span { animation: pop 0.5s var(--ease-spring); }
.h-info { flex: 1; min-width: 0; }
.h-meta { gap: 10px; margin-top: 4px; flex-wrap: wrap; }
.streak { display: inline-flex; align-items: center; gap: 4px; font-weight: 620; color: var(--text-2); }
.streak.hot { color: var(--amber); }
.streak.hot .flame { animation: flicker 1.2s ease-in-out infinite; transform-origin: bottom center; }
@keyframes flicker { 0%, 100% { transform: scale(1) rotate(-3deg); } 25% { transform: scale(1.15, 1.05) rotate(2deg); } 50% { transform: scale(0.95, 1.12) rotate(-2deg); } 75% { transform: scale(1.1) rotate(3deg); } }
.days { display: grid; grid-template-columns: repeat(var(--n, 14), 1fr); gap: 4px; margin-top: 16px; }
.day { display: flex; flex-direction: column; align-items: center; gap: 4px; background: none; border: none; cursor: pointer; padding: 2px 0; }
.dl { font-size: 10px; font-weight: 650; color: var(--text-3); }
.day.today .dl { color: var(--c); font-weight: 650; }
.dot { width: 100%; max-width: 24px; aspect-ratio: 1; border-radius: 8px; background: var(--surface-2); transition: all 0.35s var(--ease-spring); }
.day:hover .dot { transform: scale(1.15); background: color-mix(in srgb, var(--c) 25%, var(--surface-2)); }
.day.on .dot { background: var(--c); box-shadow: 0 3px 8px color-mix(in srgb, var(--c) 40%, transparent); }
@media (max-width: 860px) { .dot { max-width: 36px; border-radius: 11px; } .day { padding: 4px 0; } }
.day.today .dot { outline: 2px solid color-mix(in srgb, var(--c) 40%, transparent); outline-offset: 2px; }
.menu-wrap { position: relative; }
.menu { position: absolute; right: 0; top: 38px; z-index: 10; padding: 6px; min-width: 150px; box-shadow: var(--shadow-lg); transform-origin: top right; }
.menu button { display: flex; align-items: center; gap: 8px; width: 100%; padding: 8px 10px; border: none; background: none; border-radius: 8px; cursor: pointer; font-weight: 600; font-size: 13.5px; }
.menu button:hover { background: var(--surface-2); }
.menu button.danger { color: var(--red); }
.archived { margin-top: 24px; }
.arch-row { padding: 12px 16px; }
.freq { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; }
.freq-opt { padding: 8px 0; border-radius: 8px; border: 1px solid var(--border); background: var(--surface); font-weight: 600; font-size: 13px; cursor: pointer; transition: all 0.2s; }
.freq-opt:hover { border-color: var(--border-strong); }
.day-opt { font-size: 12px; }
.freq-opt.active { background: var(--primary); border-color: var(--primary); color: var(--on-primary); }
.preview { display: flex; align-items: center; gap: 12px; padding: 14px; border-radius: 16px; background: color-mix(in srgb, var(--c) 12%, var(--surface)); transition: background 0.4s; }
.pv-icon { width: 44px; height: 44px; border-radius: 14px; background: var(--c); display: grid; place-items: center; font-size: 22px; transition: background 0.4s, transform 0.4s var(--ease-spring); }
.emoji-grid { display: grid; grid-template-columns: repeat(10, 1fr); gap: 4px; }
.emo { aspect-ratio: 1; border: none; border-radius: 10px; background: var(--surface-2); font-size: 18px; cursor: pointer; transition: transform 0.3s var(--ease-spring), background 0.2s; }
.emo:hover { transform: scale(1.15); }
.emo.active { background: var(--primary-soft); box-shadow: inset 0 0 0 2px var(--primary); }
.swatch { width: 30px; height: 30px; border-radius: 50%; border: 3px solid var(--surface); box-shadow: 0 0 0 1px var(--border); cursor: pointer; transition: transform 0.3s var(--ease-spring); }
.swatch.active { transform: scale(1.2); box-shadow: 0 0 0 2px var(--text); }
@media (max-width: 960px) { .habit-list { grid-template-columns: 1fr; } }
@media (max-width: 860px) { .emoji-grid { grid-template-columns: repeat(7, 1fr); } }
</style>
