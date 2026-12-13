<script setup>
import { computed, onMounted } from 'vue';
import { Zap, Trophy, Lock } from 'lucide-vue-next';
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
          <div class="row wrap" style="gap: 8px; margin-top: 8px">
            <span class="chip amber"><Zap :size="12" /> {{ s.weekly_score }} this week</span>
            <span class="chip">{{ s.last_week_score }} last week</span>
            <span class="chip"><Trophy :size="12" /> {{ earned }}/{{ s.badges.length }} badges</span>
          </div>
        </div>
      </section>
      <section class="card" style="--i: 1">
        <div class="card-title">How to earn XP</div>
        <div class="col" style="gap: 6px">
          <div v-for="[e, l, x] in sources" :key="l" class="row small"><component :is="e" :size="15" class="faint" /><span class="spacer">{{ l }}</span><span class="bold nums">+{{ x }}</span></div>
        </div>
      </section>
      <section class="span-3" style="--i: 2">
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
</style>
