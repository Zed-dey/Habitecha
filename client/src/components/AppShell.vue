<script setup>
import { ref, computed, watch, nextTick, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  Sun, Sunrise, CheckSquare, CalendarDays, Timer, Sparkles, HeartPulse, Target, Moon, BookOpen,
  LineChart, Users, Settings, Trophy, Plus, MoreHorizontal, X, MoonStar, SunMedium, Pause, Play, WifiOff,
} from 'lucide-vue-next';
import { useApp } from '../stores/app.js';
import { useData } from '../stores/data.js';
import { useFocus } from '../stores/focus.js';
import XpBar from './XpBar.vue';
import Avatar from './Avatar.vue';

const app = useApp();
const data = useData();
const focus = useFocus();
const route = useRoute();
const router = useRouter();

const sections = [
  { items: [
    { to: '/', label: 'Today', icon: Sun },
    { to: '/plan', label: 'Plan', icon: Sunrise },
    { to: '/tasks', label: 'Tasks', icon: CheckSquare },
    { to: '/calendar', label: 'Calendar', icon: CalendarDays },
    { to: '/focus', label: 'Focus', icon: Timer },
  ] },
  { label: 'Track', items: [
    { to: '/habits', label: 'Habits', icon: Sparkles },
    { to: '/health', label: 'Health', icon: HeartPulse },
    { to: '/goals', label: 'Goals', icon: Target },
  ] },
  { label: 'Reflect', items: [
    { to: '/review', label: 'Review', icon: Moon },
    { to: '/journal', label: 'Journal', icon: BookOpen },
    { to: '/insights', label: 'Insights', icon: LineChart },
  ] },
  { label: 'Together', items: [{ to: '/groups', label: 'Groups', icon: Users }] },
];
const allItems = sections.flatMap((s) => s.items);
// Phones: the pages people open every day. Everything else is under More.
const mobileMain = ['/', '/tasks', '/calendar', '/habits'].map((p) => allItems.find((i) => i.to === p));

const isActive = (to) => (to === '/' ? route.path === '/' : route.path.startsWith(to));

// Sliding active indicator in the sidebar
const nav = ref(null);
const indicator = ref({ top: 0, height: 0, opacity: 0 });
async function moveIndicator() {
  await nextTick();
  const el = nav.value?.querySelector('.nav-item.active');
  if (!el) return (indicator.value = { ...indicator.value, opacity: 0 });
  indicator.value = { top: el.offsetTop, height: el.offsetHeight, opacity: 1 };
}
watch(() => route.path, moveIndicator);
onMounted(() => setTimeout(moveIndicator, 50));

const moreOpen = ref(false);
// Drag the More sheet down to close it.
const sheetDrag = ref(0);
let dragFrom = null;
const onSheetStart = (e) => (dragFrom = e.touches[0].clientY);
const onSheetMove = (e) => { if (dragFrom != null) sheetDrag.value = Math.max(0, e.touches[0].clientY - dragFrom); };
const onSheetEnd = () => { if (sheetDrag.value > 70) moreOpen.value = false; sheetDrag.value = 0; dragFrom = null; };
watch(() => route.path, () => (moreOpen.value = false));

const inviteCount = computed(() => data.invites.length);
const mm = computed(() => {
  const ms = focus.remainingMs;
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${m}:${String(s).padStart(2, '0')}`;
});
</script>

<template>
  <div class="shell">
    <aside class="sidebar">
      <router-link to="/" class="brand">
        <span class="logo"><img src="/favicon.svg" alt="" /></span>
        <span class="brand-name">Habitecha</span>
      </router-link>

      <button class="quick-btn" @click="app.quickAddOpen = true">
        <Plus :size="17" /> <span>Quick add</span> <kbd>⌘K</kbd>
      </button>

      <nav ref="nav" class="nav">
        <span class="indicator" :style="{ transform: `translateY(${indicator.top}px)`, height: indicator.height + 'px', opacity: indicator.opacity }"></span>
        <template v-for="(s, si) in sections" :key="si">
          <div v-if="s.label" class="nav-label">{{ s.label }}</div>
          <router-link v-for="item in s.items" :key="item.to" :to="item.to" class="nav-item" :class="{ active: isActive(item.to) }">
            <component :is="item.icon" :size="18" :stroke-width="2.1" />
            <span>{{ item.label }}</span>
            <span v-if="item.to === '/groups' && inviteCount" class="badge">{{ inviteCount }}</span>
            <span v-if="item.to === '/plan' && data.plannedToday === false" class="dot"></span>
          </router-link>
        </template>
      </nav>

      <div class="side-foot">
        <router-link to="/achievements" class="xp-link"><XpBar compact /></router-link>
        <div class="row foot-row">
          <router-link to="/settings" class="me">
            <Avatar :name="app.user?.name" :color="app.user?.color" :size="32" />
            <div class="me-text">
              <div class="me-name">{{ app.user?.name }}</div>
              <div class="tiny faint">Settings</div>
            </div>
          </router-link>
          <button class="btn icon ghost sm theme-btn" :title="app.theme === 'dark' ? 'Light mode' : 'Dark mode'" @click="app.toggleTheme()">
            <Transition name="scale" mode="out-in">
              <SunMedium v-if="app.theme === 'dark'" :size="18" key="s" />
              <MoonStar v-else :size="18" key="m" />
            </Transition>
          </button>
        </div>
      </div>
    </aside>

    <main class="main">
      <Transition name="slide-up">
        <div v-if="!app.online" class="offline-bar"><WifiOff :size="15" /> You're offline. Showing saved data.</div>
      </Transition>
      <slot />
    </main>

    <!-- Floating focus timer when away from the Focus page -->
    <Transition name="scale">
      <div v-if="focus.running && route.path !== '/focus'" class="focus-pill glass" @click="router.push('/focus')">
        <span class="pulse"></span>
        <Timer :size="16" />
        <span class="nums bold">{{ mm }}</span>
        <button class="btn icon sm ghost" @click.stop="focus.paused ? focus.resume() : focus.pause()">
          <Pause v-if="!focus.paused" :size="15" /><Play v-else :size="15" />
        </button>
      </div>
    </Transition>

    <!-- Mobile bottom navigation -->
    <nav class="bottom-nav glass">
      <router-link v-for="item in mobileMain.slice(0, 2)" :key="item.to" :to="item.to" class="tab" :class="{ active: isActive(item.to) }">
        <component :is="item.icon" :size="21" /><span>{{ item.label }}</span>
      </router-link>
      <button class="fab" @click="app.quickAddOpen = true" aria-label="Quick add"><Plus :size="26" :stroke-width="2.6" /></button>
      <router-link v-for="item in mobileMain.slice(2)" :key="item.to" :to="item.to" class="tab" :class="{ active: isActive(item.to) }">
        <component :is="item.icon" :size="21" /><span>{{ item.label }}</span>
      </router-link>
      <button class="tab" :class="{ active: moreOpen || !mobileMain.some((m) => isActive(m.to)) }" @click="moreOpen = !moreOpen">
        <MoreHorizontal :size="21" /><span>More</span>
        <span v-if="inviteCount" class="badge mobile">{{ inviteCount }}</span>
      </button>
    </nav>

    <Transition name="fade">
      <div v-if="moreOpen" class="sheet-backdrop" @click="moreOpen = false"></div>
    </Transition>
    <Transition name="sheet">
      <div v-if="moreOpen" class="sheet glass" :style="sheetDrag ? { transform: `translateY(${sheetDrag}px)`, transition: 'none' } : null">
        <div class="sheet-drag" @touchstart.passive="onSheetStart" @touchmove.passive="onSheetMove" @touchend="onSheetEnd" @touchcancel="onSheetEnd">
        <div class="sheet-grab"></div>
        <div class="sheet-head row">
          <XpBar compact class="spacer" />
          <button class="btn icon ghost sm" @click="moreOpen = false"><X :size="18" /></button>
        </div>
        </div>
        <div class="sheet-grid stagger">
          <router-link v-for="(item, i) in [...allItems.filter((x) => !mobileMain.includes(x)), { to: '/achievements', label: 'Trophies', icon: Trophy }, { to: '/settings', label: 'Settings', icon: Settings }]"
            :key="item.to" :to="item.to" class="sheet-item" :style="{ '--i': i }">
            <span class="icon-bubble"><component :is="item.icon" :size="20" /></span>
            <span>{{ item.label }}</span>
          </router-link>
          <button class="sheet-item" :style="{ '--i': 12 }" @click="app.toggleTheme()">
            <span class="icon-bubble"><SunMedium v-if="app.theme === 'dark'" :size="20" /><MoonStar v-else :size="20" /></span>
            <span>{{ app.theme === 'dark' ? 'Light' : 'Dark' }}</span>
          </button>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.shell { min-height: 100vh; }
.sidebar {
  position: fixed;
  inset: 0 auto 0 0;
  width: var(--sidebar-w);
  border-right: 1px solid var(--border);
  background: var(--bg);
  padding: 20px 14px 14px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  z-index: 20;
}
.brand { display: flex; align-items: center; gap: 10px; padding: 2px 8px; color: var(--text); }
.logo { width: 26px; height: 26px; display: grid; place-items: center; transition: transform 0.6s var(--ease-spring); }
.logo img { width: 26px; height: 26px; }
.brand:hover .logo { transform: rotate(-8deg); }
.brand-name { font-weight: 650; font-size: 16px; letter-spacing: -0.02em; }

.quick-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  border-radius: 9px;
  padding: 9px 12px;
  color: var(--text-2);
  font-weight: 600;
  font-size: 13.5px;
  cursor: pointer;
  transition: all 0.25s var(--ease-out);
}
.quick-btn:hover { border-color: var(--border-strong); color: var(--text); }
.quick-btn kbd { margin-left: auto; font: inherit; font-size: 11px; padding: 1px 6px; border-radius: 6px; background: var(--surface-2); border: 1px solid var(--border); }

.nav { position: relative; display: flex; flex-direction: column; gap: 2px; overflow-y: auto; flex: 1; margin: 0 -4px; padding: 0 4px; }
.indicator {
  position: absolute;
  left: 4px;
  right: 4px;
  top: 0;
  border-radius: 8px;
  background: var(--primary-soft);
  transition: transform 0.5s var(--ease-spring), height 0.3s var(--ease-out), opacity 0.3s;
  z-index: 0;
}
.nav-label { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.1em; color: var(--text-3); padding: 14px 12px 6px; }
.nav-item {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 8px 12px;
  border-radius: 8px;
  color: var(--text-2);
  font-weight: 550;
  font-size: 14px;
  transition: color 0.25s, transform 0.25s var(--ease-out);
}
.nav-item svg { transition: transform 0.45s var(--ease-spring); }
.nav-item:hover { color: var(--text); }
.nav-item:hover svg { transform: scale(1.08); }
.nav-item.active { color: var(--text); font-weight: 600; }
.badge { margin-left: auto; background: var(--text); color: var(--bg); font-size: 11px; font-weight: 700; border-radius: 99px; padding: 1px 7px; animation: pop 0.5s var(--ease-spring); }
.dot { margin-left: auto; width: 8px; height: 8px; border-radius: 50%; background: var(--amber); animation: pulse-ring 1.8s infinite; }

.side-foot { display: flex; flex-direction: column; gap: 10px; border-top: 1px solid var(--border); padding-top: 12px; }
.xp-link { color: inherit; border-radius: 12px; padding: 6px 8px; transition: background 0.2s; }
.xp-link:hover { background: var(--surface-2); }
.foot-row { gap: 6px; }
.me { display: flex; align-items: center; gap: 10px; flex: 1; min-width: 0; padding: 4px 6px; border-radius: 12px; color: var(--text); transition: background 0.2s; }
.me:hover { background: var(--surface-2); }
.me-text { min-width: 0; }
.me-name { font-weight: 600; font-size: 13.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.main { margin-left: var(--sidebar-w); min-height: 100vh; position: relative; }
.offline-bar { position: sticky; top: 0; z-index: 15; display: flex; gap: 8px; align-items: center; justify-content: center; padding: 8px; font-size: 13px; font-weight: 600; background: var(--amber); color: #fff; }

.focus-pill {
  position: fixed;
  right: 22px;
  bottom: 22px;
  z-index: 30;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 6px 6px 14px;
  border-radius: 99px;
  border: 1px solid var(--border);
  box-shadow: var(--shadow-lg);
  cursor: pointer;
  color: var(--text);
  transition: transform 0.3s var(--ease-spring);
}
.focus-pill:hover { transform: scale(1.05); }
.pulse { width: 8px; height: 8px; border-radius: 50%; background: var(--accent); animation: pulse-ring 1.5s infinite; }

.bottom-nav { display: none; }
.sheet, .sheet-backdrop { display: none; }

@media (max-width: 860px) {
  .sidebar { display: none; }
  .main { margin-left: 0; }
  .focus-pill { bottom: 96px; right: 14px; }
  .bottom-nav {
    position: fixed;
    left: 10px;
    right: 10px;
    bottom: calc(10px + env(safe-area-inset-bottom));
    z-index: 25;
    display: flex;
    align-items: center;
    justify-content: space-around;
    padding: 6px;
    border-radius: 18px;
    border: 1px solid var(--border);
    box-shadow: var(--shadow);
  }
  .tab {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    font-size: 10.5px;
    font-weight: 650;
    color: var(--text-3);
    padding: 6px 8px;
    border-radius: 14px;
    background: none;
    border: none;
    min-width: 54px;
    transition: color 0.25s, transform 0.3s var(--ease-spring);
  }
  .tab.active { color: var(--text); }
  .tab.active svg { animation: pop 0.45s var(--ease-spring); }
  .tab:active { transform: scale(0.9); }
  .badge.mobile { position: absolute; top: 0; right: 6px; margin: 0; font-size: 10px; padding: 0 5px; }
  .fab {
    width: 54px;
    height: 54px;
    margin-top: -26px;
    border-radius: 16px;
    border: none;
    background: var(--primary);
    color: var(--on-primary);
    display: grid;
    place-items: center;
    box-shadow: var(--shadow);
    transition: transform 0.35s var(--ease-spring);
  }
  .fab:active { transform: scale(0.88) rotate(90deg); }

  .sheet-backdrop { display: block; position: fixed; inset: 0; background: rgba(10, 8, 20, 0.35); z-index: 40; }
  .sheet {
    display: block;
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 41;
    border-radius: 28px 28px 0 0;
    border: 1px solid var(--border);
    padding: 10px 18px calc(24px + env(safe-area-inset-bottom));
    box-shadow: var(--shadow-lg);
  }
  .sheet-grab { width: 40px; height: 5px; border-radius: 99px; background: var(--border-strong); margin: 0 auto 10px; }
  .sheet-head { margin-bottom: 14px; }
  .sheet-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
  .sheet-item { display: flex; flex-direction: column; align-items: center; gap: 6px; font-size: 12px; font-weight: 650; color: var(--text-2); background: none; border: none; padding: 6px 0; }
  .sheet-item .icon-bubble { width: 50px; height: 50px; border-radius: 16px; }
  .sheet-enter-active { transition: transform 0.5s var(--ease-out); }
  .sheet-leave-active { transition: transform 0.25s ease-in; }
  .sheet-enter-from, .sheet-leave-to { transform: translateY(100%); }
}
</style>
