<script setup>
import { INSIGHT_ICONS } from '../lib/icons.js';
import { computed, ref, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { Sunrise, Star, Footprints, Droplets, Timer, Sparkles, CalendarClock, ArrowRight, Plus, Lightbulb, ListTodo, Moon, Flame } from 'lucide-vue-next';
import { useApp } from '../stores/app.js';
import { useData } from '../stores/data.js';
import { api } from '../lib/api.js';
import { today, greeting, fmtTime, fmtDay, fmtDuration } from '../lib/date.js';
import { habitStreak, dueToday as habitDue, frequencyLabel } from '../lib/streak.js';
import CheckBox from '../components/CheckBox.vue';
import { weekStart } from '../lib/date.js';
import WaterControls from '../components/WaterControls.vue';
import TaskItem from '../components/TaskItem.vue';
import TaskEditor from '../components/TaskEditor.vue';
import ProgressRing from '../components/ProgressRing.vue';
import { isMobile } from '../lib/mobile.js';
import SyncStepsButton from '../components/SyncStepsButton.vue';
import CountUp from '../components/CountUp.vue';
import WaterGlass from '../components/WaterGlass.vue';
import { confettiFrom } from '../lib/confetti.js';

const app = useApp();
const data = useData();
const router = useRouter();
const t = today();

const editing = ref(null);
const editorOpen = ref(false);
const edit = (task) => { editing.value = task; editorOpen.value = true; };

const top3 = computed(() => data.tasks.filter((x) => x.top3_date === t));
const top3Done = computed(() => top3.value.filter((x) => x.done).length);
const dueToday = computed(() =>
  data.tasks.filter((x) => !x.done && x.top3_date !== t && x.due_date && x.due_date <= t).sort((a, b) => (a.due_date < b.due_date ? -1 : 1)),
);
const upcoming = computed(() => {
  const now = Date.now();
  const end = new Date();
  end.setHours(23, 59, 59);
  return data.events
    .filter((e) => new Date(e.end_at) > now && new Date(e.start_at) < end && e.kind !== 'focus')
    .sort((a, b) => new Date(a.start_at) - new Date(b.start_at))
    .slice(0, 5);
});
const steps = computed(() => data.stepsByDay[t] || 0);
const water = computed(() => data.waterByDay[t] || 0);
// Weekly habits that already hit this week's target drop out of today's count.
const habitsDue = computed(() => data.activeHabits.filter((h) => habitDue(data.checksByHabit[h.id] || [], t, h.per_week, h.days, weekStart.value)));
const habitsDone = computed(() => habitsDue.value.filter((h) => data.checkSet.has(`${h.id}|${t}`)).length);
const focusToday = computed(() => todayFocus.value);
const todayFocus = ref(0);
const insight = ref(null);
const showPlanBanner = computed(() => data.plannedToday === false && new Date().getHours() < 15);
const eveningBanner = computed(() => new Date().getHours() >= 18);

onMounted(async () => {
  try {
    const [focus, ins] = await Promise.all([api.get(`/focus?from=${t}`), api.get('/insights?days=60')]);
    todayFocus.value = focus.filter((f) => f.ended_at && new Date(f.started_at).toDateString() === new Date().toDateString()).reduce((s, f) => s + f.actual_min, 0);
    insight.value = ins.insights.length ? ins.insights[new Date().getDate() % ins.insights.length] : null;
  } catch {}
});

const rings = computed(() => [
  { key: 'steps', label: 'Steps', icon: Footprints, value: steps.value, goal: app.user?.step_goal || 8000, grad: ['var(--mint)'], fmt: (v) => v.toLocaleString(), to: '/health' },
  { key: 'water', label: 'Water', icon: Droplets, value: water.value, goal: app.user?.water_goal_ml || 2000, grad: ['var(--blue)'], fmt: (v) => `${(v / 1000).toFixed(1)}L`, to: '/health' },
  { key: 'focus', label: 'Focus', icon: Timer, value: focusToday.value, goal: 120, grad: ['var(--violet)'], fmt: (v) => fmtDuration(v), to: '/focus' },
  { key: 'habits', label: 'Habits', icon: Sparkles, value: habitsDone.value, goal: Math.max(1, habitsDue.value.length), grad: ['var(--amber)'], fmt: (v) => `${v}/${habitsDue.value.length}`, to: '/habits' },
]);

async function toggleHabit(h, e) {
  const el = e?.currentTarget || e?.target;
  try {
    const on = await data.toggleHabit(h.id, t);
    if (on) {
      const s = habitStreak(data.checksByHabit[h.id] || [], t, h.per_week, weekStart.value);
      if (s.unit === 'week' && s.weekDone === s.target) {
        confettiFrom(el);
        app.toast(`${h.title}: weekly target hit.`, 'success', { icon: '🔥' });
      } else if (s.unit === 'day' && s.streak > 1 && s.streak % 7 === 0) {
        confettiFrom(el);
        app.toast(`${s.streak}-day streak on ${h.title}!`, 'success', { icon: '🔥' });
      }
    }
  } catch (err) {
    app.error(err);
  }
}
const streakOf = (h) => habitStreak(data.checksByHabit[h.id] || [], t, h.per_week, weekStart.value);
const isDue = (h) => habitDue(data.checksByHabit[h.id] || [], t, h.per_week, h.days, weekStart.value);
const showRest = ref(false);
const restHabits = computed(() => data.activeHabits.filter((h) => !isDue(h)));
const habitOrder = computed(() => [...habitsDue.value, ...(showRest.value ? restHabits.value : [])]);
</script>

<template>
  <div class="page">
    <header class="page-head">
      <div>
        <div class="eyebrow">{{ fmtDay(t, { weekday: 'long', month: 'long', day: 'numeric' }) }}</div>
        <h1>{{ greeting() }}, {{ app.firstName }}</h1>
      </div>
      <span class="spacer"></span>
      <button class="btn" @click="app.quickAddOpen = true"><Plus :size="17" /> Quick add</button>
    </header>

    <Transition name="slide-up">
      <router-link v-if="showPlanBanner" to="/plan" class="banner plan card hover">
        <div class="sun"><Sunrise :size="22" /></div>
        <div>
          <h3>Start with a 2-minute plan</h3>
          <p class="small muted">Look at today's events and overdue tasks, then pick your top 3.</p>
        </div>
        <span class="spacer"></span>
        <span class="btn primary">Plan my day <ArrowRight :size="16" /></span>
      </router-link>
      <router-link v-else-if="eveningBanner" to="/review" class="banner evening card hover">
        <div class="sun moon"><Moon :size="20" /></div>
        <div>
          <h3>Wind down with an evening review</h3>
          <p class="small muted">See what got done and what slipped. It takes a minute.</p>
        </div>
        <span class="spacer"></span>
        <span class="btn">Review <ArrowRight :size="16" /></span>
      </router-link>
    </Transition>

    <div class="grid cols-3 stagger">
      <!-- Top 3 -->
      <section class="card span-2 o-top3" style="--i: 0">
        <div class="card-title">
          <span class="icon-bubble amber"><Star :size="17" /></span> Today's top 3
          <span class="spacer"></span>
          <span v-if="top3.length" class="chip" :class="top3Done === top3.length ? 'mint' : 'amber'">{{ top3Done }}/{{ top3.length }} done</span>
        </div>
        <div v-if="top3.length" class="top3-progress"><span :style="{ width: (top3Done / top3.length) * 100 + '%' }"></span></div>
        <TransitionGroup v-if="top3.length" name="list" tag="div" class="col tasks">
          <TaskItem v-for="task in top3" :key="task.id" :task="task" @edit="edit" />
        </TransitionGroup>
        <div v-else class="empty compact-empty">
          <span class="emoji">🎯</span>
          <h3>No top 3 yet</h3>
          <p class="small">Three priorities make the day feel finished.</p>
          <router-link to="/plan" class="btn soft sm" style="margin-top: 10px">Pick your top 3</router-link>
        </div>
      </section>

      <!-- Up next -->
      <section class="card o-next" style="--i: 1">
        <div class="card-title"><span class="icon-bubble cyan"><CalendarClock :size="17" /></span> Up next</div>
        <div v-if="upcoming.length" class="timeline">
          <router-link v-for="(e, i) in upcoming" :key="e.id" to="/calendar" class="tl-item" :style="{ '--i': i }" :class="e.kind">
            <span class="tl-dot"></span>
            <div>
              <div class="bold small">{{ e.title }}</div>
              <div class="tiny faint">{{ fmtTime(e.start_at) }} – {{ fmtTime(e.end_at) }}</div>
            </div>
          </router-link>
        </div>
        <div v-else class="empty compact-empty"><span class="emoji">🌤️</span><p class="small">Nothing else on the calendar today.</p></div>
      </section>

      <!-- Rings -->
      <section class="card span-2 rings-card o-rings" style="--i: 2">
        <div class="rings">
          <router-link v-for="(r, i) in rings" :key="r.key" :to="r.to" class="ring-item" :style="{ '--i': i }">
            <ProgressRing :value="r.value / r.goal" :size="isMobile ? 64 : 96" :stroke="isMobile ? 7 : 10" :gradient="r.grad">
              <component :is="r.icon" :size="isMobile ? 17 : 22" :style="{ color: r.grad[1] }" />
            </ProgressRing>
            <div class="ring-val bold">{{ r.fmt(r.value) }}</div>
            <div class="tiny faint">{{ r.label }}</div>
          </router-link>
        </div>
        <div class="rings-sync"><SyncStepsButton small /></div>
      </section>

      <!-- Water quick add -->
      <section class="card water-card o-water" style="--i: 3">
        <div class="card-title"><span class="icon-bubble water-bubble"><Droplets :size="17" /></span> Hydration</div>
        <div class="row water-row">
          <WaterGlass :ml="water" :goal="app.user?.water_goal_ml" :size="70" />
          <div class="col" style="gap: 10px; flex: 1; min-width: 0">
            <div class="water-num"><CountUp :value="water" /> <span class="faint small">/ {{ (app.user?.water_goal_ml || 2000).toLocaleString() }} ml</span></div>
            <WaterControls :day="t" />
          </div>
        </div>
      </section>

      <!-- Habits -->
      <section class="card span-2 o-habits" style="--i: 4">
        <div class="card-title"><span class="icon-bubble mint"><Sparkles :size="17" /></span> Habits <span class="spacer"></span><router-link to="/habits" class="small">All habits</router-link></div>
        <div v-if="data.activeHabits.length" class="habit-pills">
          <button v-for="h in habitOrder" :key="h.id" class="habit-pill" :class="{ on: data.checkSet.has(`${h.id}|${t}`), rest: !isDue(h) }" :style="{ '--c': h.color }" @click="toggleHabit(h, $event)">
            <span class="hp-icon">{{ h.icon }}</span>
            <span class="hp-title">{{ h.title }}</span>
            <span v-if="streakOf(h).unit === 'week'" class="hp-week">{{ streakOf(h).weekDone }}/{{ streakOf(h).target }} this week</span>
            <span v-if="streakOf(h).streak > 1" class="hp-streak"><Flame :size="12" />{{ streakOf(h).streak }}{{ streakOf(h).unit === 'week' ? 'w' : '' }}</span>
          </button>
          <button v-if="restHabits.length" class="habit-pill more-pill" @click="showRest = !showRest">{{ showRest ? 'Hide' : `${restHabits.length} not due today` }}</button>
          <p v-if="!habitsDue.length && !showRest" class="small faint nothing-due">Nothing due today.</p>
        </div>
        <div v-else class="empty compact-empty"><span class="emoji">🌱</span><p class="small">Add a habit to start a streak.</p><router-link to="/habits" class="btn soft sm" style="margin-top: 10px">Add habit</router-link></div>
      </section>

      <!-- Insight -->
      <section class="card insight-card o-insight" style="--i: 5">
        <div class="card-title"><span class="icon-bubble pink"><Lightbulb :size="17" /></span> Insight</div>
        <Transition name="fade" mode="out-in">
          <div v-if="insight" class="insight">
            <div class="insight-emoji"><component :is="INSIGHT_ICONS[insight.id] || Sparkles" :size="20" :stroke-width="1.7" /></div>
            <p class="insight-text">{{ insight.text }}</p>
            <router-link to="/insights" class="small">See all insights <ArrowRight :size="13" style="vertical-align: -2px" /></router-link>
          </div>
          <p v-else class="small muted">Keep logging for a week or two and patterns will show up here.</p>
        </Transition>
      </section>

      <!-- Due -->
      <section class="card span-3 o-due" style="--i: 6">
        <div class="card-title"><span class="icon-bubble"><ListTodo :size="17" /></span> Due today &amp; overdue <span v-if="habitsDue.length" class="chip tiny">{{ habitsDue.length }} habit{{ habitsDue.length === 1 ? '' : 's' }}</span><span class="spacer"></span><router-link to="/tasks" class="small">All tasks</router-link></div>
        <TransitionGroup v-if="dueToday.length || habitsDue.length" name="list" tag="div" class="col tasks">
          <div v-for="h in habitsDue" :key="'h' + h.id" class="habit-task" :class="{ done: data.checkSet.has(`${h.id}|${t}`) }" :style="{ '--c': h.color }">
            <CheckBox :checked="data.checkSet.has(`${h.id}|${t}`)" :color="h.color" @toggle="(e) => toggleHabit(h, e)" />
            <div class="ht-body">
              <div class="ht-title"><span>{{ h.icon }}</span> {{ h.title }}</div>
              <div class="ht-meta"><span class="ht-tag">Habit</span>{{ frequencyLabel(h.per_week, h.days) }}<template v-if="streakOf(h).unit === 'week'"> · {{ streakOf(h).weekDone }}/{{ streakOf(h).target }} this week</template></div>
            </div>
          </div>
          <TaskItem v-for="task in dueToday" :key="task.id" :task="task" @edit="edit" />
        </TransitionGroup>
        <div v-else class="empty compact-empty"><span class="emoji">🎉</span><p class="small">You're all caught up.</p></div>
      </section>
    </div>

    <TaskEditor :open="editorOpen" :task="editing" @close="editorOpen = false" />
  </div>
</template>

<style scoped>
.banner { display: flex; align-items: center; gap: 16px; margin-bottom: 18px; color: var(--text); overflow: hidden; position: relative; }

.sun { width: 44px; height: 44px; border-radius: 10px; display: grid; place-items: center; background: var(--surface-2); color: var(--text-2); flex: none; }
.tasks { position: relative; gap: 8px; }
.top3-progress { height: 4px; border-radius: 99px; background: var(--surface-2); margin: -4px 0 14px; overflow: hidden; }
.top3-progress span { display: block; height: 100%; background: var(--accent); border-radius: inherit; transition: width 0.8s var(--ease-spring); }
.compact-empty { padding: 18px 10px; }
.compact-empty .emoji { font-size: 32px; }

.timeline { display: flex; flex-direction: column; gap: 4px; position: relative; }
.timeline::before { content: ''; position: absolute; left: 6px; top: 10px; bottom: 10px; width: 2px; background: var(--border); border-radius: 2px; }
.tl-item { display: flex; gap: 14px; align-items: flex-start; padding: 7px 8px 7px 0; color: var(--text); border-radius: 10px; animation: rise-in 0.5s var(--ease-out) both; animation-delay: calc(var(--i) * 70ms + 200ms); transition: transform 0.25s var(--ease-out); }
.tl-item:hover { transform: translateX(4px); }
.tl-dot { position: relative; z-index: 1; width: 14px; height: 14px; border-radius: 50%; background: var(--surface); border: 3px solid var(--violet); flex: none; margin-top: 3px; }
.tl-item.block .tl-dot { border-color: var(--cyan); }
.tl-item.workout .tl-dot { border-color: var(--mint); }

.rings-card { padding: 22px 16px; }
.rings-sync { display: flex; justify-content: center; margin-top: 6px; }
.rings-sync:empty { display: none; }
.rings { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.ring-item { display: flex; flex-direction: column; align-items: center; gap: 2px; color: var(--text); padding: 6px; border-radius: 16px; transition: transform 0.35s var(--ease-spring), background 0.2s; }
.ring-item:hover { transform: translateY(-4px); background: var(--surface-2); }
.ring-val { margin-top: 8px; font-size: 15px; }

.water-row { gap: 16px; align-items: center; }
.water-bubble { background: color-mix(in srgb, var(--water) 12%, var(--surface)); color: var(--water); }
.water-num { font-size: 22px; font-weight: 650; color: var(--water); }
.water-num .faint { color: var(--text-3); }

.habit-pills { display: flex; flex-wrap: wrap; gap: 8px; }
.habit-pill { display: flex; align-items: center; gap: 8px; padding: 8px 14px 8px 8px; border-radius: 99px; border: 1.5px solid var(--border-strong); background: var(--surface); cursor: pointer; font-weight: 650; font-size: 14px; transition: all 0.35s var(--ease-spring); }
.habit-pill:hover { transform: translateY(-2px); border-color: var(--c); }
.habit-pill:active { transform: scale(0.94); }
.hp-icon { width: 30px; height: 30px; display: grid; place-items: center; border-radius: 50%; background: var(--surface-2); font-size: 16px; transition: transform 0.5s var(--ease-spring), background 0.3s; }
.habit-pill.on { background: color-mix(in srgb, var(--c) 14%, var(--surface)); border-color: var(--c); color: color-mix(in srgb, var(--c) 70%, var(--text)); }
.habit-pill.on .hp-icon { background: var(--c); transform: rotate(360deg) scale(1.05); }
.hp-week { font-size: 11.5px; font-weight: 600; color: var(--text-3); }
.habit-pill.rest { opacity: 0.6; }
.more-pill { border-style: dashed; color: var(--text-3); font-size: 13px; }
.nothing-due { align-self: center; margin: 0; }
.hp-streak { display: inline-flex; align-items: center; gap: 2px; font-size: 12px; color: var(--amber); font-weight: 620; }

.insight { display: flex; flex-direction: column; gap: 8px; }
.insight-emoji { width: 36px; height: 36px; display: grid; place-items: center; border-radius: 9px; background: var(--surface-2); color: var(--text-2); }
.insight-text { font-weight: 550; font-size: 15.5px; line-height: 1.45; }

@media (max-width: 860px) {
  /* Phones: what to do today first, then the trackers */
  .o-top3 { order: 1; } .o-due { order: 2; } .o-rings { order: 3; } .o-water { order: 4; }
  .o-next { order: 5; } .o-habits { order: 6; } .o-insight { order: 7; }
  .rings-card { padding: 14px 8px; }
  .rings { gap: 2px; }
  .ring-item { padding: 4px 0; }
  .ring-val { margin-top: 4px; font-size: 14px; }
  .banner { flex-wrap: wrap; }
  .banner .btn { width: 100%; }
}

.habit-task { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--border); background: var(--surface); box-shadow: inset 3px 0 0 var(--c); transition: opacity 0.3s, border-color 0.2s; }
.habit-task:hover { border-color: var(--border-strong); }
.habit-task.done { opacity: 0.6; }
.habit-task.done .ht-title { text-decoration: line-through; color: var(--text-3); }
.ht-body { flex: 1; min-width: 0; }
.ht-title { font-weight: 600; display: flex; gap: 6px; align-items: center; }
.ht-meta { font-size: 12px; color: var(--text-3); font-weight: 550; margin-top: 3px; display: flex; align-items: center; gap: 6px; }
.ht-tag { font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: color-mix(in srgb, var(--c) 75%, var(--text)); }
</style>
