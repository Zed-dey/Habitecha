<script setup>
import { ref, computed } from 'vue';
import { useRouter } from 'vue-router';
import { Sunrise, CalendarDays, AlertTriangle, Star, Wand2, Check, ArrowRight, ArrowLeft, Plus, Clock, CalendarClock } from 'lucide-vue-next';
import { useApp } from '../stores/app.js';
import { useData } from '../stores/data.js';
import { api } from '../lib/api.js';
import { today, addDays, fmtTime, relDay, fmtDuration, at } from '../lib/date.js';
import { parseTask } from '../lib/nlp.js';
import { confetti } from '../lib/confetti.js';

const app = useApp();
const data = useData();
const router = useRouter();
const t = today();
const step = ref(0);
const dir = ref(1);
const steps = [
  { label: 'Your day', icon: CalendarDays },
  { label: 'Catch up', icon: AlertTriangle },
  { label: 'Top 3', icon: Star },
  { label: 'Schedule', icon: Wand2 },
];
const go = (n) => { dir.value = n > step.value ? 1 : -1; step.value = n; };

const todaysEvents = computed(() => {
  const end = at(t, 23, 59).getTime();
  const start = at(t, 0).getTime();
  return data.events.filter((e) => new Date(e.start_at).getTime() < end && new Date(e.end_at).getTime() > start && e.kind !== 'focus')
    .sort((a, b) => new Date(a.start_at) - new Date(b.start_at));
});
// The bar covers the whole day, midnight to midnight. Events are clipped to today
// and overlaps counted once, so booked + free always adds up to 24 hours.
const DAY_MIN = 24 * 60;
const dayStart = at(t, 0).getTime();
const clip = (e) => {
  const s = Math.max(0, (new Date(e.start_at) - dayStart) / 60000);
  const en = Math.min(DAY_MIN, (new Date(e.end_at) - dayStart) / 60000);
  return [s, Math.max(s, en)];
};
const busyMin = computed(() => {
  let total = 0;
  let reach = 0;
  for (const [s, e] of todaysEvents.value.map(clip).sort((a, b) => a[0] - b[0])) {
    if (e > reach) total += e - Math.max(s, reach);
    reach = Math.max(reach, e);
  }
  return total;
});
const freeMin = computed(() => Math.max(0, DAY_MIN - busyMin.value));
const segStyle = (e) => {
  const [s, en] = clip(e);
  return { left: (s / DAY_MIN) * 100 + '%', width: Math.max(0.6, ((en - s) / DAY_MIN) * 100) + '%' };
};
const TICKS = [0, 3, 6, 9, 12, 15, 18, 21, 24];
const tickLabel = (h) => (h % 12 === 0 ? 12 : h % 12) + (h < 12 || h === 24 ? 'am' : 'pm');
const nowPct = computed(() => ((Date.now() - dayStart) / 60000 / DAY_MIN) * 100);

const overdue = computed(() => data.tasks.filter((x) => !x.done && x.due_date && x.due_date < t));
async function reschedule(task, day) {
  try { await data.update('tasks', task.id, { due_date: day }); } catch (e) { app.error(e); }
}
async function complete(task) {
  try { await data.toggleTask(task); } catch (e) { app.error(e); }
}

const candidates = computed(() => {
  const open = data.tasks.filter((x) => !x.done);
  const score = (x) => (x.due_date && x.due_date <= t ? 0 : x.due_date && x.due_date <= addDays(t, 2) ? 1 : 2) * 10 - (x.priority || 0);
  return [...open].sort((a, b) => score(a) - score(b));
});
const picked = ref(data.tasks.filter((x) => x.top3_date === t && !x.done).map((x) => x.id).slice(0, 3));
function togglePick(id) {
  const i = picked.value.indexOf(id);
  if (i >= 0) picked.value.splice(i, 1);
  else if (picked.value.length < 3) picked.value.push(id);
  else app.toast('Three is the magic number. Unpick one first.', 'info', { icon: '✋' });
}
const newTask = ref('');
async function addTask() {
  const p = parseTask(newTask.value);
  if (!p.title) return;
  try {
    const row = await data.create('tasks', { ...p, due_date: p.due_date || t });
    newTask.value = '';
    if (picked.value.length < 3) picked.value.push(row.id);
  } catch (e) { app.error(e); }
}

// Step 4: auto-schedule
const plan = ref(null);
const planning = ref(false);
async function savePlanAndSuggest() {
  try {
    await data.savePlan(picked.value);
  } catch (e) { return app.error(e); }
  go(3);
  planning.value = true;
  try {
    const endOfDay = at(t, 18).getTime() > Date.now() + 3600000 ? at(t, 18) : at(t, 22);
    plan.value = await api.post('/ai/plan-day', { day: t, window_start: new Date(Math.max(Date.now(), at(t, 9).getTime())).toISOString(), window_end: endOfDay.toISOString() });
    plan.value.blocks.forEach((b) => (b.keep = true));
  } catch (e) {
    app.error(e);
  } finally {
    planning.value = false;
  }
}
async function applyPlan() {
  const keep = (plan.value?.blocks || []).filter((b) => b.keep);
  try {
    for (const b of keep) {
      const task = data.taskMap[b.task_id];
      await data.create('events', { title: task?.title || 'Time block', start_at: b.start, end_at: b.end, kind: 'block', task_id: b.task_id });
    }
    finish(keep.length);
  } catch (e) { app.error(e); }
}
function finish(n = 0) {
  confetti({ count: 120, y: innerHeight * 0.3 });
  app.toast(n ? `Day planned with ${n} time block${n > 1 ? 's' : ''}. Go get it!` : 'Day planned. Go get it!', 'success', { icon: '🌅' });
  router.push('/');
}
</script>

<template>
  <div class="page plan-page">
    <header class="page-head">
      <div class="sun-badge"><Sunrise :size="26" /></div>
      <div>
        <div class="eyebrow">Morning planning · about 2 minutes</div>
        <h1>Plan your day</h1>
      </div>
    </header>

    <div class="stepper">
      <button v-for="(s, i) in steps" :key="i" class="st" :class="{ active: step === i, done: step > i }" @click="i < 3 && go(i)">
        <span class="st-dot"><Check v-if="step > i" :size="14" :stroke-width="3" /><component v-else :is="s.icon" :size="14" /></span>
        <span class="st-label">{{ s.label }}</span>
      </button>
      <div class="st-track"><span :style="{ width: (step / (steps.length - 1)) * 100 + '%' }"></span></div>
    </div>

    <div class="stage">
      <Transition :name="dir > 0 ? 'step-next' : 'step-prev'" mode="out-in">
        <!-- Step 1 -->
        <section v-if="step === 0" key="0" class="card step-card">
          <h2>Here's the shape of today</h2>
          <p class="muted">{{ todaysEvents.length ? `${todaysEvents.length} event${todaysEvents.length > 1 ? 's' : ''}, about ${fmtDuration(busyMin)} booked and ${fmtDuration(freeMin)} free in the day.` : 'Your calendar is clear. Plenty of room for deep work.' }}</p>
          <div class="day-bar">
            <span v-for="e in todaysEvents" :key="e.id" class="seg" :class="e.kind" :style="segStyle(e)" :title="`${e.title} · ${fmtTime(e.start_at)} – ${fmtTime(e.end_at)}`"></span>
            <span v-if="nowPct > 0 && nowPct < 100" class="now-mark" :style="{ left: nowPct + '%' }" title="Now"></span>
            <span class="tick" v-for="h in TICKS" :key="h" :class="{ first: h === 0, last: h === 24, minor: h % 6 !== 0 }" :style="{ left: (h / 24) * 100 + '%' }">{{ tickLabel(h) }}</span>
          </div>
          <div class="col ev-list stagger">
            <div v-for="(e, i) in todaysEvents" :key="e.id" class="ev-row" :style="{ '--i': i }">
              <span class="ev-time nums"><Clock :size="13" /> {{ fmtTime(e.start_at) }}</span>
              <span class="bold">{{ e.title }}</span>
              <span class="chip" :class="{ cyan: e.kind === 'block', mint: e.kind === 'workout', violet: e.kind === 'event' }">{{ e.kind === 'block' ? 'Time block' : e.kind }}</span>
            </div>
          </div>
          <div class="step-foot"><span class="spacer"></span><button class="btn primary" @click="go(1)">Next <ArrowRight :size="16" /></button></div>
        </section>

        <!-- Step 2 -->
        <section v-else-if="step === 1" key="1" class="card step-card">
          <h2>{{ overdue.length ? 'A few things slipped' : 'Nothing overdue' }}</h2>
          <p class="muted">{{ overdue.length ? 'Decide what happens to each: today, tomorrow, done, or later.' : 'Clean slate. Nice.' }}</p>
          <TransitionGroup name="list" tag="div" class="col overdue-list">
            <div v-for="task in overdue" :key="task.id" class="od-row">
              <div class="od-text">
                <div class="bold">{{ task.title }}</div>
                <div class="tiny od-due">Was due {{ relDay(task.due_date).toLowerCase() }}</div>
              </div>
              <div class="row od-actions">
                <button class="btn sm soft" @click="reschedule(task, t)">Today</button>
                <button class="btn sm" @click="reschedule(task, addDays(t, 1))">Tomorrow</button>
                <button class="btn sm" @click="reschedule(task, addDays(t, 7))">Next week</button>
                <button class="btn sm icon" title="Mark done" @click="complete(task)"><Check :size="15" /></button>
              </div>
            </div>
          </TransitionGroup>
          <div v-if="!overdue.length" class="empty"><span class="emoji">✨</span></div>
          <div class="step-foot"><button class="btn ghost" @click="go(0)"><ArrowLeft :size="16" /> Back</button><span class="spacer"></span><button class="btn primary" @click="go(2)">Next <ArrowRight :size="16" /></button></div>
        </section>

        <!-- Step 3 -->
        <section v-else-if="step === 2" key="2" class="card step-card">
          <h2>Pick your top 3</h2>
          <p class="muted">If only three things happen today, which should they be?</p>
          <div class="slots">
            <div v-for="n in 3" :key="n" class="slot" :class="{ filled: picked[n - 1] }">
              <span class="slot-n">{{ n }}</span>
              <Transition name="scale" mode="out-in">
                <span v-if="picked[n - 1]" :key="picked[n - 1]" class="slot-title">{{ data.taskMap[picked[n - 1]]?.title }}</span>
                <span v-else class="faint small">Choose below</span>
              </Transition>
            </div>
          </div>
          <div class="row add-row">
            <input class="input" v-model="newTask" placeholder="Add a task, e.g. “call the bank 2pm 15m”" @keydown.enter="addTask" />
            <button class="btn icon" @click="addTask"><Plus :size="18" /></button>
          </div>
          <div class="cand-list">
            <TransitionGroup name="list">
              <button v-for="task in candidates" :key="task.id" class="cand" :class="{ picked: picked.includes(task.id) }" @click="togglePick(task.id)">
                <span class="cand-n">{{ picked.includes(task.id) ? picked.indexOf(task.id) + 1 : '' }}</span>
                <span class="cand-title">{{ task.title }}</span>
                <span v-if="task.due_date" class="chip" :class="{ red: task.due_date < t, amber: task.due_date === t }">{{ relDay(task.due_date) }}</span>
                <span v-if="task.estimate_min" class="tiny faint">{{ fmtDuration(task.estimate_min) }}</span>
              </button>
            </TransitionGroup>
          </div>
          <div class="step-foot"><button class="btn ghost" @click="go(1)"><ArrowLeft :size="16" /> Back</button><span class="spacer"></span>
            <button class="btn primary" :disabled="!picked.length" @click="savePlanAndSuggest">Lock in top {{ picked.length || 3 }} <ArrowRight :size="16" /></button>
          </div>
        </section>

        <!-- Step 4 -->
        <section v-else key="3" class="card step-card">
          <h2>Want me to block out time?</h2>
          <p class="muted">Suggested time blocks around your events. Untick any you don't want.</p>
          <div v-if="planning" class="col" style="margin-top: 18px; gap: 10px">
            <div class="skeleton" style="height: 54px" v-for="n in 3" :key="n"></div>
          </div>
          <template v-else-if="plan">
            <div class="ai-msg"><Wand2 :size="16" /> {{ plan.message }} <span class="tiny faint">({{ plan.source === 'claude' ? 'AI' : 'auto' }})</span></div>
            <div class="col stagger" style="gap: 8px; margin-top: 14px">
              <label v-for="(b, i) in plan.blocks" :key="i" class="block-row" :class="{ off: !b.keep }" :style="{ '--i': i }">
                <input type="checkbox" v-model="b.keep" />
                <span class="b-time nums"><CalendarClock :size="14" /> {{ fmtTime(b.start) }} – {{ fmtTime(b.end) }}</span>
                <span class="bold">{{ data.taskMap[b.task_id]?.title }}</span>
                <span class="tiny faint">{{ b.reason }}</span>
              </label>
            </div>
          </template>
          <div class="step-foot"><button class="btn ghost" @click="finish(0)">Skip</button><span class="spacer"></span>
            <button class="btn primary" :disabled="planning || !plan?.blocks?.some((b) => b.keep)" @click="applyPlan">Add blocks &amp; start the day <ArrowRight :size="16" /></button>
          </div>
        </section>
      </Transition>
    </div>
  </div>
</template>

<style scoped>
.plan-page { max-width: 780px; }
.sun-badge { width: 44px; height: 44px; border-radius: 10px; display: grid; place-items: center; background: var(--surface-2); color: var(--text-2); animation: float 3.5s ease-in-out infinite; }
.stepper { position: relative; display: flex; justify-content: space-between; margin-bottom: 22px; padding: 0 6px; }
.st { position: relative; z-index: 1; display: flex; flex-direction: column; align-items: center; gap: 6px; background: none; border: none; cursor: pointer; color: var(--text-3); font-weight: 650; font-size: 12.5px; }
.st-dot { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; background: var(--surface); border: 2px solid var(--border-strong); transition: all 0.4s var(--ease-spring); }
.st.active { color: var(--primary); }
.st.active .st-dot { border-color: var(--primary); background: var(--primary); color: var(--on-primary); transform: scale(1.1); }
.st.done .st-dot { background: var(--surface-2); border-color: var(--border-strong); color: var(--text); }
.st-track { position: absolute; left: 40px; right: 40px; top: 15px; height: 3px; background: var(--border); border-radius: 3px; }
.st-track span { display: block; height: 100%; background: var(--text); border-radius: inherit; transition: width 0.6s var(--ease-out); }
.stage { position: relative; }
.step-card { padding: 28px; }
.step-card > p.muted { margin-top: 6px; }
.step-foot { display: flex; align-items: center; gap: 10px; margin-top: 24px; }
.step-next-enter-active, .step-prev-enter-active { transition: all 0.45s var(--ease-out); }
.step-next-leave-active, .step-prev-leave-active { transition: all 0.2s ease-in; }
.step-next-enter-from { opacity: 0; transform: translateX(40px); }
.step-next-leave-to { opacity: 0; transform: translateX(-30px); }
.step-prev-enter-from { opacity: 0; transform: translateX(-40px); }
.step-prev-leave-to { opacity: 0; transform: translateX(30px); }

.day-bar { position: relative; height: 34px; margin: 22px 0 30px; border-radius: 10px; background: var(--surface-2); }
.seg { position: absolute; top: 4px; bottom: 4px; border-radius: 6px; background: var(--violet); animation: grow-x 0.7s var(--ease-out) both; transform-origin: left; }
.seg.block { background: var(--cyan); }
.seg.workout { background: var(--mint); }
@keyframes grow-x { from { transform: scaleX(0); } }
.tick { position: absolute; top: 38px; font-size: 10.5px; color: var(--text-3); font-weight: 600; transform: translateX(-50%); white-space: nowrap; }
.tick.first { transform: none; }
.tick.last { transform: translateX(-100%); }
@media (max-width: 560px) { .tick.minor { display: none; } }
.now-mark { position: absolute; top: -3px; bottom: -3px; width: 2px; border-radius: 2px; background: var(--red); transform: translateX(-1px); }
.ev-list { gap: 8px; }
.ev-row { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 12px; background: var(--surface-2); }
.ev-time { display: inline-flex; align-items: center; gap: 5px; color: var(--text-2); font-size: 13px; font-weight: 650; min-width: 90px; }
.ev-row .chip { margin-left: auto; text-transform: capitalize; }

.overdue-list { position: relative; margin-top: 16px; gap: 8px; }
.od-row { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 14px; border: 1px solid var(--border); background: var(--surface); flex-wrap: wrap; }
.od-text { flex: 1; min-width: 160px; }
.od-due { color: var(--red); font-weight: 650; }
.od-actions { gap: 6px; flex-wrap: wrap; }

.slots { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin: 18px 0; }
.slot { display: flex; align-items: center; gap: 10px; padding: 12px; min-height: 64px; border-radius: 16px; border: 2px dashed var(--border-strong); transition: all 0.4s var(--ease-spring); }
.slot.filled { border-style: solid; border-color: var(--border-strong); background: var(--surface); }
.slot-n { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; font-weight: 650; font-size: 13px; background: var(--surface-2); color: var(--text-3); flex: none; transition: all 0.4s var(--ease-spring); }
.slot.filled .slot-n { background: var(--primary); color: var(--on-primary); }
.slot-title { font-weight: 700; font-size: 13.5px; line-height: 1.3; }
.add-row { margin-bottom: 12px; gap: 8px; }
.cand-list { position: relative; display: flex; flex-direction: column; gap: 6px; max-height: 340px; overflow-y: auto; padding: 2px; }
.cand { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 13px; border: 1.5px solid var(--border); background: var(--surface); cursor: pointer; text-align: left; transition: all 0.3s var(--ease-out); width: 100%; }
.cand:hover { border-color: var(--primary); transform: translateX(3px); }
.cand.picked { border-color: var(--text); background: var(--surface-2); }
.cand-n { width: 24px; height: 24px; border-radius: 50%; border: 2px solid var(--border-strong); display: grid; place-items: center; font-size: 12px; font-weight: 650; flex: none; transition: all 0.35s var(--ease-spring); }
.cand.picked .cand-n { background: var(--primary); border-color: var(--primary); color: var(--on-primary); transform: scale(1.1); }
.cand-title { flex: 1; font-weight: 600; }

.ai-msg { display: flex; align-items: center; gap: 8px; margin-top: 16px; padding: 12px 14px; border-radius: 14px; background: var(--primary-soft); color: var(--primary); font-weight: 650; font-size: 14px; }
.block-row { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 14px; border: 1px solid var(--border); cursor: pointer; transition: opacity 0.3s, transform 0.3s var(--ease-out); flex-wrap: wrap; }
.block-row.off { opacity: 0.45; }
.block-row input { accent-color: var(--primary); width: 18px; height: 18px; }
.b-time { display: inline-flex; gap: 6px; align-items: center; font-weight: 700; color: var(--cyan); font-size: 13px; min-width: 130px; }
@media (max-width: 860px) {
  .slots { grid-template-columns: 1fr; }
  .st-label { display: none; }
  .step-card { padding: 20px; }
}
</style>
