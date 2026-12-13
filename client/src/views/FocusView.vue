<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import { useRoute } from 'vue-router';
import { Play, Pause, Square, Zap, Coffee, MessageCircleWarning, Check, Target, X, Trash2 } from 'lucide-vue-next';
import { useApp } from '../stores/app.js';
import { useData } from '../stores/data.js';
import { useFocus } from '../stores/focus.js';
import { fmtDuration, fmtTime, relDay, localDate } from '../lib/date.js';
import { confetti } from '../lib/confetti.js';
import BarChart from '../components/BarChart.vue';
import Modal from '../components/Modal.vue';

const app = useApp();
const data = useData();
const focus = useFocus();
const route = useRoute();

const taskId = ref(route.query.task || '');
const presets = computed(() => [
  { min: app.user?.focus_minutes || 25, label: 'Pomodoro' },
  { min: 50, label: 'Deep' },
  { min: 90, label: 'Flow' },
]);
const minutes = ref(app.user?.focus_minutes || 25);
const custom = ref(false);

onMounted(() => data.ensure('focus'));

const task = computed(() => data.taskMap[focus.session?.task_id || taskId.value]);
const mmss = computed(() => {
  const ms = focus.running ? focus.remainingMs : minutes.value * 60000;
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
});
const breakLeft = computed(() => {
  if (!focus.breakUntil) return null;
  const ms = Math.max(0, focus.breakUntil - focus.now);
  return `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;
});

const R = 140;
const C = 2 * Math.PI * R;

async function start() {
  try {
    await focus.start(taskId.value || null, Number(minutes.value));
  } catch (e) { app.error(e); }
}
async function stop(markTaskDone = false) {
  const tid = focus.session?.task_id;
  const res = await focus.finish(focus.remainingMs <= 0);
  if (markTaskDone && tid) {
    const t = data.taskMap[tid];
    if (t && !t.done) await data.toggleTask(t);
    confetti({ count: 100 });
  }
  return res;
}
watch(() => focus.breakUntil, (v, old) => { if (v && !old) confetti({ count: 80, y: innerHeight * 0.35 }); });

const distractOpen = ref(false);
const distractNote = ref('');
const quickNotes = ['Phone', 'Slack / chat', 'Email', 'Someone talked to me', 'Social media', 'Hungry'];
async function logDistraction(note) {
  const n = (note || distractNote.value).trim();
  if (!n) return;
  try {
    await focus.distraction(n);
    distractOpen.value = false;
    distractNote.value = '';
    app.toast('Noted. Back to it!', 'info', { icon: '🧘' });
  } catch (e) { app.error(e); }
}

const history = computed(() => data.focus.filter((f) => f.ended_at).slice(0, 12));
async function removeSession(s) {
  if (!confirm(`Delete this ${fmtDuration(s.actual_min)} session${s.task_title ? ` on “${s.task_title}”` : ''}? Its calendar block and distraction notes go too.`)) return;
  try {
    await data.removeFocus(s.id);
    app.toast('Session deleted', 'info');
  } catch (e) { app.error(e); }
}
const week = computed(() => {
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = localDate(d);
    const mins = data.focus.filter((f) => f.ended_at && localDate(new Date(f.started_at)) === key).reduce((s, f) => s + f.actual_min, 0);
    out.push({ label: d.toLocaleDateString(undefined, { weekday: 'narrow' }), value: mins, highlight: i === 0, tip: fmtDuration(mins) });
  }
  return out;
});
const weekTotal = computed(() => week.value.reduce((s, d) => s + d.value, 0));
const estimateCompare = computed(() => {
  if (!task.value?.estimate_min) return null;
  const spent = data.focus.filter((f) => f.task_id === task.value.id && f.ended_at).reduce((s, f) => s + f.actual_min, 0) + (focus.running ? Math.round(focus.elapsedMs / 60000) : 0);
  return { spent, est: task.value.estimate_min, pct: Math.min(1.5, spent / task.value.estimate_min) };
});
</script>

<template>
  <div class="page focus-page" :class="{ running: focus.running && !focus.paused }">
    <header class="page-head">
      <div>
        <div class="eyebrow">{{ fmtDuration(weekTotal) }} focused this week</div>
        <h1>Focus</h1>
      </div>
    </header>

    <div class="focus-grid">
      <section class="card timer-card">
        <div class="timer-wrap">
          <div class="aura"></div>
          <svg class="timer-svg" viewBox="0 0 320 320">
            <circle cx="160" cy="160" :r="R" stroke="var(--surface-2)" stroke-width="6" fill="none" />
            <g class="ticks"><line v-for="n in 60" :key="n" x1="160" y1="8" x2="160" :y2="n % 5 === 0 ? 18 : 13" :transform="`rotate(${n * 6} 160 160)`" /></g>
            <circle cx="160" cy="160" :r="R" stroke="var(--text)" stroke-width="6" fill="none" stroke-linecap="round"
              :stroke-dasharray="C" :stroke-dashoffset="C * (1 - (focus.running ? focus.progress : 0))" transform="rotate(-90 160 160)" class="prog" />
          </svg>
          <div class="timer-center">
            <Transition name="fade" mode="out-in">
              <div v-if="breakLeft && !focus.running" key="b" class="col center-col">
                <Coffee :size="30" class="brk-icon" />
                <div class="time nums">{{ breakLeft }}</div>
                <div class="small muted">Break time. Stretch, sip water.</div>
              </div>
              <div v-else key="t" class="col center-col">
                <div class="mode-label">{{ focus.running ? (focus.paused ? 'Paused' : 'Focusing') : 'Ready' }}</div>
                <div class="time nums">{{ mmss }}</div>
                <div class="task-label">{{ task?.title || 'Open focus' }}</div>
              </div>
            </Transition>
          </div>
        </div>

        <Transition name="fade" mode="out-in">
          <div v-if="!focus.running" key="setup" class="setup col">
            <div class="presets">
              <button v-for="p in presets" :key="p.label" class="preset" :class="{ active: !custom && minutes === p.min }" @click="minutes = p.min; custom = false">
                <span class="bold">{{ p.min }}m</span><span class="tiny faint">{{ p.label }}</span>
              </button>
              <button class="preset" :class="{ active: custom }" @click="custom = true"><span class="bold">…</span><span class="tiny faint">Custom</span></button>
            </div>
            <Transition name="collapse"><div v-if="custom"><input class="input" type="range" min="5" max="180" step="5" v-model.number="minutes" /><div class="tiny faint center-text">{{ minutes }} minutes</div></div></Transition>
            <select class="select" v-model="taskId">
              <option value="">No task (open focus)</option>
              <option v-for="t in data.openTasks" :key="t.id" :value="t.id">{{ t.title }}{{ t.estimate_min ? ` · est. ${fmtDuration(t.estimate_min)}` : '' }}</option>
            </select>
            <button class="btn primary lg block start-btn" @click="start"><Play :size="18" fill="currentColor" /> Start focus</button>
          </div>
          <div v-else key="run" class="run-controls">
            <button class="btn lg" @click="focus.paused ? focus.resume() : focus.pause()">
              <template v-if="focus.paused"><Play :size="18" /> Resume</template><template v-else><Pause :size="18" /> Pause</template>
            </button>
            <button class="btn lg distract" @click="distractOpen = true"><MessageCircleWarning :size="18" /> Got pulled away</button>
            <button class="btn lg" @click="stop(false)"><Square :size="16" /> End</button>
            <button v-if="focus.session?.task_id" class="btn lg soft" @click="stop(true)"><Check :size="18" /> Done with task</button>
            <button class="btn icon ghost" title="Discard session" @click="focus.cancel()"><X :size="18" /></button>
          </div>
        </Transition>

        <Transition name="slide-up">
          <div v-if="estimateCompare" class="estimate">
            <div class="row small"><Target :size="15" /> <span>Estimate vs actual</span><span class="spacer"></span><span class="bold nums">{{ fmtDuration(estimateCompare.spent) }} / {{ fmtDuration(estimateCompare.est) }}</span></div>
            <div class="est-bar"><span :class="{ over: estimateCompare.pct > 1 }" :style="{ width: Math.min(100, estimateCompare.pct * 100) + '%' }"></span></div>
          </div>
        </Transition>
      </section>

      <div class="col side">
        <section class="card">
          <div class="card-title"><Zap :size="17" class="amber" /> This week</div>
          <BarChart :data="week" :height="140" color="var(--violet)" :format="fmtDuration" />
        </section>
        <section class="card">
          <div class="card-title">Recent sessions</div>
          <TransitionGroup name="list" tag="div" class="col hist">
            <div v-for="s in history" :key="s.id" class="hist-row">
              <span class="h-dot" :class="{ ok: s.completed }"></span>
              <div class="h-body">
                <div class="small bold">{{ s.task_title || 'Open focus' }}</div>
                <div class="tiny faint">{{ relDay(localDate(new Date(s.started_at))) }} · {{ fmtTime(s.started_at) }}<template v-if="s.distraction_count"> · {{ s.distraction_count }} distraction{{ s.distraction_count > 1 ? 's' : '' }}</template></div>
              </div>
              <span class="chip" :class="s.completed ? 'mint' : ''">{{ fmtDuration(s.actual_min) }}</span>
              <button class="btn icon sm ghost del" title="Delete session" @click="removeSession(s)"><Trash2 :size="14" /></button>
            </div>
          </TransitionGroup>
          <p v-if="!history.length" class="small faint">Your sessions will appear here.</p>
        </section>
      </div>
    </div>

    <Modal :open="distractOpen" title="What pulled you away?" :width="420" @close="distractOpen = false">
      <div class="row wrap" style="gap: 8px">
        <button v-for="n in quickNotes" :key="n" class="btn sm" @click="logDistraction(n)">{{ n }}</button>
      </div>
      <input class="input" v-model="distractNote" placeholder="Something else…" @keydown.enter="logDistraction()" />
      <template #footer><button class="btn primary" @click="logDistraction()">Log it</button></template>
    </Modal>
  </div>
</template>

<style scoped>
.focus-grid { display: grid; grid-template-columns: 1.3fr 1fr; gap: 18px; align-items: start; }
.timer-card { display: flex; flex-direction: column; align-items: center; padding: 30px 24px; gap: 22px; }
.timer-wrap { position: relative; width: min(320px, 78vw); aspect-ratio: 1; }
.aura { position: absolute; inset: 14%; border-radius: 50%; border: 1px solid var(--border); opacity: 0.6; transition: opacity 0.6s; }
.running .aura { animation: breathe 5s ease-in-out infinite; opacity: 0.35; }
@keyframes breathe { 0%, 100% { transform: scale(0.92); opacity: 0.22; } 50% { transform: scale(1.12); opacity: 0.45; } }
.timer-svg { position: relative; width: 100%; height: 100%; }
.ticks line { stroke: var(--border-strong); stroke-width: 2; stroke-linecap: round; }
.prog { transition: stroke-dashoffset 0.6s linear;  }
.timer-center { position: absolute; inset: 0; display: grid; place-items: center; }
.center-col { align-items: center; gap: 4px; text-align: center; }
.mode-label { font-size: 12px; font-weight: 620; letter-spacing: 0.14em; text-transform: uppercase; color: var(--text-3); }
.time { font-size: clamp(48px, 13vw, 68px); font-weight: 650; letter-spacing: -0.04em; line-height: 1; }
.task-label { max-width: 200px; font-size: 14px; font-weight: 600; color: var(--text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.brk-icon { color: var(--amber); animation: float 2.5s ease-in-out infinite; }
.setup { width: 100%; max-width: 420px; gap: 12px; }
.presets { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.preset { display: flex; flex-direction: column; align-items: center; padding: 10px 6px; border-radius: 14px; border: 1.5px solid var(--border); background: var(--surface); cursor: pointer; transition: all 0.3s var(--ease-spring); }
.preset:hover { transform: translateY(-2px); }
.preset.active { border-color: var(--primary); background: var(--primary-soft); transform: scale(1.04); }
.center-text { text-align: center; }
input[type='range'] { padding: 8px 0; accent-color: var(--primary); background: none; }
.start-btn { }
.run-controls { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
.distract { color: var(--amber); }
.estimate { width: 100%; max-width: 420px; }
.est-bar { height: 8px; border-radius: 99px; background: var(--surface-2); margin-top: 8px; overflow: hidden; }
.est-bar span { display: block; height: 100%; border-radius: inherit; background: var(--mint); transition: width 0.8s var(--ease-out); }
.est-bar span.over { background: var(--amber); }
.side { gap: 18px; }
.amber { color: var(--amber); }
.hist { position: relative; gap: 4px; }
.hist-row { display: flex; align-items: center; gap: 10px; padding: 8px 4px; border-bottom: 1px solid var(--border); }
.hist-row:last-child { border-bottom: none; }
.h-dot { width: 9px; height: 9px; border-radius: 50%; background: var(--border-strong); flex: none; }
.h-dot.ok { background: var(--mint); }
.h-body { flex: 1; min-width: 0; }
@media (max-width: 960px) { .focus-grid { grid-template-columns: 1fr; } }
.hist-row .del { opacity: 0; transition: opacity 0.2s; }
.hist-row:hover .del, .hist-row .del:focus-visible { opacity: 1; }
@media (hover: none) { .hist-row .del { opacity: 1; } }
</style>
