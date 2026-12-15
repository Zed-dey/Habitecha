<script setup>
import { computed, watch, onMounted, onUnmounted } from 'vue';
import { useRoute } from 'vue-router';
import { useApp } from './stores/app.js';
import { useData } from './stores/data.js';
import { useFocus } from './stores/focus.js';
import { connect, disconnect } from './lib/realtime.js';
import AppShell from './components/AppShell.vue';
import Toasts from './components/Toasts.vue';
import QuickAdd from './components/QuickAdd.vue';
import LevelUp from './components/LevelUp.vue';
import ScopeDialog from './components/ScopeDialog.vue';
import YesterdayCheck from './components/YesterdayCheck.vue';
import { weekStart } from './lib/date.js';

const app = useApp();
const data = useData();
const focus = useFocus();
const route = useRoute();
const bare = computed(() => route.meta.bare);

let firstHello = true;
function onMessage(msg) {
  if (msg.type === 'hello') {
    if (!firstHello) data.refresh('*'); // reconnected: catch up on anything missed
    firstHello = false;
  }
  if (msg.type === 'changed') data.refresh(msg.entity);
}

watch(
  () => app.authed,
  (authed) => {
    if (authed) {
      data.init().catch((e) => app.error(e));
      firstHello = true;
      connect(onMessage);
    } else {
      disconnect();
      data.$reset();
    }
  },
  { immediate: true },
);

let timer;
const onKey = (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && app.authed) {
    e.preventDefault();
    app.quickAddOpen = !app.quickAddOpen;
  }
};
// Calendars and weekly habit targets follow the user's first day of the week.
watch(() => app.user?.week_start, (v) => (weekStart.value = v ?? 0), { immediate: true });
const setOnline = () => (app.online = navigator.onLine);
// Pages work out "today" when they open. If the app stays open past midnight
// (common for an installed PWA), reload when it comes back so today is right.
const openedOn = new Date().toDateString();
const onVisible = () => {
  if (document.visibilityState === 'visible' && new Date().toDateString() !== openedOn) location.reload();
};
onMounted(() => {
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('focus', onVisible);
  timer = setInterval(() => focus.tick(), 500);
  window.addEventListener('keydown', onKey);
  window.addEventListener('online', setOnline);
  window.addEventListener('offline', setOnline);
});
onUnmounted(() => {
  clearInterval(timer);
  window.removeEventListener('keydown', onKey);
});
</script>

<template>

  <router-view v-if="bare" v-slot="{ Component }">
    <Transition name="page" mode="out-in">
      <component :is="Component" :key="route.path" />
    </Transition>
  </router-view>

  <AppShell v-else>
    <router-view v-slot="{ Component }">
      <Transition name="page" mode="out-in">
        <component :is="Component" :key="route.path" />
      </Transition>
    </router-view>
  </AppShell>

  <QuickAdd v-if="app.authed" />
  <LevelUp />
  <YesterdayCheck v-if="app.authed && !bare" />
  <ScopeDialog />
  <Toasts />
</template>
