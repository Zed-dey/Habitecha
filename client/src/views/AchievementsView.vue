<script setup>
import { computed, onMounted } from 'vue';
import { Zap, Trophy, Lock, CalendarX2, CircleSlash } from 'lucide-vue-next';
import { parseDay } from '../lib/date.js';
import { useApp } from '../stores/app.js';
import ProgressRing from '../components/ProgressRing.vue';
import CountUp from '../components/CountUp.vue';
import { BADGE_ICONS, CheckCircle2, Sparkles, Headphones, Footprints, Droplets, Dumbbell, Sunrise, Moon, NotebookPen } from '../lib/icons.js';

const app = useApp();
onMounted(() => app.loadStats());
const s = computed(() => app.stats);
const earned = computed(() => s.value?.badges.filter((b) => b.earned).length || 0);
const sources = [
  [CheckCircle2, 'Complete a task', 10], [Sparkles, 'Check off a habit', 5], [Headphones, 'Focus for 10 minutes', 6], [Footprints, 'Hit your step goal', 10],
  [Droplets, 'Hit your water goal', 5], [Dumbbell, 'Log a workout', 15], [Sunrise, 'Plan your morning', 10], [Moon, 'Write a review', 20], [NotebookPen, 'Journal entry', 5],
];
const penalties = [[CalendarX2, 'Task not done by its due day', -15], [CircleSlash, 'Missed habit check-in', -10]];
const missXp = (m) => m.count * (m.kind === 'task' ? 15 : 10);
// Weekly habit misses are filed under the first day of the week.
const isWeekly = (m) => m.weekly;
</script>
<template>
  <div class="page">
    <header class="page-head"><div><div class="eyebrow">Gentle gamification</div><h1>Achievements</h1></div></header>
    <div v-if="s" class="grid cols-3 stagger">
      <section class="card level-card span-2" style="--i: 0">
        <ProgressRing :value="s.progress" :size="150" :stroke="14">
          <div class="col" style="gap: 0; align-items: center"><span class="tiny faint bold">LEVEL</span><span class="lvl nums">{{ s.level }}</span></div>
        </ProgressRing>
        <div class="col" style="gap: 6px">
          <h2><CountUp :value="s.xp" /> XP</h2>
          <p class="muted small">{{ (s.next - s.xp).toLocaleString() }} XP to level {{ s.level + 1 }}</p>
          <p v-if="s.xp_lost" class="tiny faint">{{ s.xp_earned.toLocaleString() }} earned · <span class="lost">−{{ s.xp_lost.toLocaleString() }}</span> from missed tasks and habits</p>
          <div class="row wrap" style="gap: 8px; margin-top: 8px">
            <span class="chip amber"><Zap :size="12" /> {{ s.weekly_score }} this week</span>
            <span class="chip">{{ s.last_week_score }} last week</span>
            <span class="chip"><Trophy :size="12" /> {{ earned }}/{{ s.badges.length }} badges</span>
          </div>
        </div>
      </section>
      <section class="card" style="--i: 1">
        <div class="card-title">How XP works</div>
        <div class="col" style="gap: 6px">
          <div v-for="[e, l, x] in sources" :key="l" class="row small"><component :is="e" :size="15" class="faint" /><span class="spacer">{{ l }}</span><span class="bold nums">+{{ x }}</span></div>
          <div class="divider"></div>
          <div v-for="[e, l, x] in penalties" :key="l" class="row small"><component :is="e" :size="15" class="faint" /><span class="spacer">{{ l }}</span><span class="bold nums lost">{{ x }}</span></div>
          <p class="tiny faint" style="margin: 4px 0 0">Daily habits count each unticked day; weekly ones count each check-in short of the week's target. Tick a forgotten day and its XP comes back.</p>
        </div>
      </section>
      <section v-if="s.recent_misses?.length" class="card span-3 misses" style="--i: 2">
        <div class="card-title">Missed in the last two weeks <span class="chip lost-chip">−{{ s.recent_misses.reduce((a, m) => a + missXp(m), 0) }} XP</span></div>
        <div class="miss-list">
          <div v-for="(m, i) in s.recent_misses" :key="m.kind + m.title + m.day" class="miss" :style="{ '--i': i }">
            <component :is="m.kind === 'task' ? CalendarX2 : CircleSlash" :size="15" class="faint" />
            <span class="spacer"><b>{{ m.title || (m.kind === 'task' ? 'Task' : 'Habit') }}</b><span class="tiny faint"> · {{ m.kind === 'task' ? 'due' : m.count > 1 || isWeekly(m) ? 'week of' : '' }} {{ parseDay(m.day).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) }}<template v-if="m.count > 1"> · {{ m.count }} short</template></span></span>
            <span class="bold nums lost">−{{ missXp(m) }}</span>
          </div>
        </div>
      </section>
      <section class="span-3" style="--i: 3">
        <h3 style="margin-bottom: 12px">Badges</h3>
        <div class="badges">
          <div v-for="(b, i) in s.badges" :key="b.id" class="card badge" :class="{ earned: b.earned }" :style="{ '--i': i }">
            <div class="b-icon"><component :is="BADGE_ICONS[b.id]" :size="24" :stroke-width="1.6" /><span v-if="!b.earned" class="lock"><Lock :size="12" /></span></div>
            <div class="bold">{{ b.name }}</div>
            <div class="tiny faint">{{ b.desc }}</div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
<style scoped>
.level-card { display: flex; align-items: center; gap: 28px; flex-wrap: wrap; }
.lvl { font-size: 46px; font-weight: 650; line-height: 1; }
.badges { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 12px; }
.badge { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 4px; padding: 20px 14px; animation: rise-in 0.5s var(--ease-out) both; animation-delay: calc(var(--i) * 40ms); }
.b-icon { position: relative; width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center; background: var(--surface-2); color: var(--text-3); opacity: 0.55; margin-bottom: 6px; transition: all 0.5s var(--ease-spring); }
.badge.earned .b-icon { opacity: 1; background: var(--primary); color: var(--on-primary); }
.badge.earned:hover .b-icon { transform: rotate(-8deg) scale(1.06); }
.lock { position: absolute; right: 0; bottom: 0; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; background: var(--surface); border: 1px solid var(--border); }
.lost { color: var(--red); }
.lost-chip { color: var(--red); }
.divider { height: 1px; background: var(--border); margin: 6px 0; }
.miss-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 6px 18px; }
.miss { display: flex; align-items: center; gap: 10px; padding: 8px 0; border-bottom: 1px solid var(--border); font-size: 13.5px; animation: rise-in 0.4s var(--ease-out) both; animation-delay: calc(var(--i) * 30ms); }
</style>
