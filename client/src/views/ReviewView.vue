<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import { Moon, CalendarRange, CheckCircle2, AlertCircle, Timer, Footprints, Droplets, Sparkles, Wand2, Save, ArrowRight, Dumbbell } from 'lucide-vue-next';
import { useApp } from '../stores/app.js';
import { useData } from '../stores/data.js';
import { api } from '../lib/api.js';
import { today, addDays, fmtDay, fmtDuration, relDay } from '../lib/date.js';
import Segmented from '../components/Segmented.vue';
import CountUp from '../components/CountUp.vue';
import { confetti } from '../lib/confetti.js';

const app = useApp();
const data = useData();
const t = today();
const kind = ref(new Date().getDay() === 0 ? 'weekly' : 'evening');
const facts = ref(null);
const form = ref({ wins: '', slipped: '', notes: '', summary: '' });
const loading = ref(false);
const generating = ref(false);
const saving = ref(false);

async function load() {
  loading.value = true;
  try {
    await data.ensure('reviews');
    facts.value = await api.get(`/reviews/facts?kind=${kind.value}&day=${t}`);
    const existing = data.reviews.find((r) => r.kind === kind.value && r.day === t);
    form.value = { wins: existing?.wins || '', slipped: existing?.slipped || '', notes: existing?.notes || '', summary: existing?.summary || '' };
  } catch (e) { app.error(e); } finally { loading.value = false; }
}
watch(kind, load);
onMounted(load);

const tiles = computed(() => {
  const f = facts.value;
  if (!f) return [];
  return [
    { label: 'Tasks done', value: f.done.length, icon: CheckCircle2, c: '#22c55e' },
    { label: 'Focus', value: f.focus.minutes, fmt: fmtDuration, icon: Timer, c: '#ff6b9d' },
    { label: kind.value === 'weekly' ? 'Avg steps' : 'Steps', value: Number(f.steps.avg), icon: Footprints, c: '#06b6d4' },
    { label: 'Habits', value: f.habits.possible ? Math.round((f.habits.checks / f.habits.possible) * 100) : 0, suffix: '%', icon: Sparkles, c: '#f59e0b' },
    { label: 'Water', value: f.water_ml / 1000, decimals: 1, suffix: 'L', icon: Droplets, c: '#3b82f6' },
  ];
});

async function moveToTomorrow(task) {
  try {
    await data.update('tasks', task.id, { due_date: addDays(t, 1), top3_date: null });
    facts.value.slipped = facts.value.slipped.filter((x) => x.id !== task.id);
  } catch (e) { app.error(e); }
}
async function generate() {
  generating.value = true;
  try {
    const r = await api.post('/ai/weekly-summary', { day: t });
    form.value.summary = '';
    // Type the summary in for a little flourish
    const text = r.summary;
    for (let i = 0; i <= text.length; i += 3) {
      form.value.summary = text.slice(0, i);
      await new Promise((res) => setTimeout(res, 8));
    }
    form.value.summary = text;
  } catch (e) { app.error(e); } finally { generating.value = false; }
}
async function save() {
  saving.value = true;
  try {
    const isNew = !data.reviews.find((r) => r.kind === kind.value && r.day === t);
    await api.put('/reviews', { kind: kind.value, day: t, ...form.value });
    await data.load('reviews');
    app.loadStats();
    if (isNew) confetti({ count: 90, y: innerHeight * 0.4 });
    app.toast(isNew ? 'Review saved · +20 XP' : 'Review updated', 'success', { icon: kind.value === 'weekly' ? '📆' : '🌙' });
  } catch (e) { app.error(e); } finally { saving.value = false; }
}
const past = computed(() => data.reviews.filter((r) => !(r.day === t && r.kind === kind.value)).slice(0, 8));
</script>

<template>
  <div class="page review-page">
    <header class="page-head">
      <div>
        <div class="eyebrow">{{ facts ? (kind === 'weekly' ? `${fmtDay(facts.from)} – ${fmtDay(facts.to)}` : fmtDay(t, { weekday: 'long', month: 'long', day: 'numeric' })) : '' }}</div>
        <h1>{{ kind === 'weekly' ? 'Weekly review' : 'Evening review' }}</h1>
      </div>
      <span class="spacer"></span>
      <Segmented v-model="kind" :options="[{ value: 'evening', label: 'Evening' }, { value: 'weekly', label: 'Weekly' }]" />
    </header>

    <Transition name="fade" mode="out-in">
      <div v-if="loading || !facts" key="l" class="grid cols-4"><div v-for="n in 4" :key="n" class="skeleton" style="height: 96px"></div></div>
      <div v-else :key="kind" class="col review-body">
        <div class="tiles stagger">
          <div v-for="(tile, i) in tiles" :key="tile.label" class="card tile" :style="{ '--i': i, '--c': tile.c }">
            <component :is="tile.icon" :size="18" class="t-icon" />
            <div class="t-val nums">
              <template v-if="tile.fmt">{{ tile.fmt(tile.value) }}</template>
              <template v-else><CountUp :value="tile.value" :decimals="tile.decimals || 0" />{{ tile.suffix || '' }}</template>
            </div>
            <div class="tiny faint">{{ tile.label }}</div>
          </div>
        </div>

        <div class="grid cols-2">
          <section class="card">
            <div class="card-title"><CheckCircle2 :size="18" class="mint" /> What got done <span class="chip mint">{{ facts.done.length }}</span></div>
            <div class="col done-list stagger">
              <div v-for="(d, i) in facts.done.slice(0, 15)" :key="d.id" class="done-row" :style="{ '--i': i }"><span class="tick">✓</span>{{ d.title }}</div>
              <p v-if="!facts.done.length" class="small faint">Nothing marked done. Rest days count too.</p>
              <p v-if="facts.done.length > 15" class="tiny faint">and {{ facts.done.length - 15 }} more</p>
            </div>
            <div v-if="facts.workouts.length" class="row wrap" style="gap: 6px; margin-top: 12px">
              <span v-for="(w, i) in facts.workouts" :key="i" class="chip pink"><Dumbbell :size="12" />{{ w.type }} {{ fmtDuration(w.duration_min) }}</span>
            </div>
          </section>
          <section class="card">
            <div class="card-title"><AlertCircle :size="18" class="amber" /> What slipped <span class="chip amber">{{ facts.slipped.length }}</span></div>
            <TransitionGroup name="list" tag="div" class="col slip-list">
              <div v-for="s in facts.slipped" :key="s.id" class="slip-row">
                <div class="spacer"><div class="small bold">{{ s.title }}</div><div class="tiny faint">{{ s.due_date ? `Due ${relDay(s.due_date).toLowerCase()}` : 'Top 3 pick' }}</div></div>
                <button class="btn sm" @click="moveToTomorrow(s)">Tomorrow <ArrowRight :size="13" /></button>
              </div>
            </TransitionGroup>
            <p v-if="!facts.slipped.length" class="small faint">Nothing slipped. 🙌</p>
          </section>
        </div>

        <section v-if="kind === 'weekly'" class="card summary-card">
          <div class="card-title"><Wand2 :size="18" class="violet" /> Weekly summary <span class="spacer"></span>
            <button class="btn sm soft" :disabled="generating" @click="generate"><Wand2 :size="14" /> {{ generating ? 'Writing…' : form.summary ? 'Regenerate' : 'Generate' }}</button>
          </div>
          <p v-if="form.summary" class="summary">{{ form.summary }}<span v-if="generating" class="caret"></span></p>
          <p v-else class="small faint">Get an automatic summary of your week: wins, slips and one suggestion.</p>
        </section>

        <section class="card">
          <div class="card-title">{{ kind === 'weekly' ? 'Reflect on the week' : 'Reflect on today' }}</div>
          <div class="col" style="gap: 14px">
            <div class="field"><label>🏆 Wins</label><textarea class="textarea" v-model="form.wins" placeholder="What went well?"></textarea></div>
            <div class="field"><label>🧩 What got in the way</label><textarea class="textarea" v-model="form.slipped" placeholder="Why did things slip?"></textarea></div>
            <div class="field"><label>🧭 {{ kind === 'weekly' ? 'Focus for next week' : 'Tomorrow' }}</label><textarea class="textarea" v-model="form.notes" placeholder="One thing to do differently"></textarea></div>
            <div class="row"><span class="spacer"></span><button class="btn primary" :disabled="saving" @click="save"><Save :size="16" /> Save review</button></div>
          </div>
        </section>

        <section v-if="past.length" class="past">
          <h3 class="muted" style="margin-bottom: 10px">Past reviews</h3>
          <div class="col" style="gap: 8px">
            <details v-for="r in past" :key="r.id" class="card past-item">
              <summary><component :is="r.kind === 'weekly' ? CalendarRange : Moon" :size="15" /> <span class="bold">{{ r.kind === 'weekly' ? 'Week ending' : '' }} {{ fmtDay(r.day) }}</span></summary>
              <div class="col small past-body">
                <p v-if="r.summary" class="muted">{{ r.summary }}</p>
                <p v-if="r.wins"><b>Wins:</b> {{ r.wins }}</p>
                <p v-if="r.slipped"><b>In the way:</b> {{ r.slipped }}</p>
                <p v-if="r.notes"><b>Next:</b> {{ r.notes }}</p>
              </div>
            </details>
          </div>
        </section>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.review-page { max-width: 980px; }
.review-body { gap: 18px; }
.tiles { display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px; }
.tile { padding: 16px; display: flex; flex-direction: column; gap: 2px; position: relative; overflow: hidden; }
.tile::after { content: ''; position: absolute; right: -20px; top: -20px; width: 70px; height: 70px; border-radius: 50%; background: var(--c); opacity: 0.1; }
.t-icon { color: var(--c); margin-bottom: 6px; }
.t-val { font-size: 24px; font-weight: 800; }
.mint { color: var(--mint); }
.amber { color: var(--amber); }
.violet { color: var(--violet); }
.done-list { gap: 6px; }
.done-row { display: flex; align-items: center; gap: 10px; font-size: 14px; font-weight: 550; }
.tick { width: 20px; height: 20px; border-radius: 50%; display: grid; place-items: center; background: var(--mint); color: #fff; font-size: 11px; font-weight: 900; flex: none; }
.slip-list { position: relative; gap: 8px; }
.slip-row { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 12px; background: var(--surface-2); }
.summary-card { background: linear-gradient(135deg, rgba(124, 92, 255, 0.08), var(--surface) 60%); }
.summary { font-size: 15.5px; line-height: 1.65; font-weight: 500; }
.caret { display: inline-block; width: 2px; height: 1.1em; background: var(--primary); vertical-align: text-bottom; margin-left: 2px; animation: blink 0.8s step-end infinite; }
@keyframes blink { 50% { opacity: 0; } }
.past-item { padding: 14px 16px; }
.past-item summary { display: flex; align-items: center; gap: 8px; cursor: pointer; list-style: none; }
.past-body { gap: 6px; margin-top: 10px; }
@media (max-width: 960px) { .tiles { grid-template-columns: repeat(3, 1fr); } }
@media (max-width: 600px) { .tiles { grid-template-columns: repeat(2, 1fr); } }
</style>
