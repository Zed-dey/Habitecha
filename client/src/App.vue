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
const setOnline = () => (app.online = navigator.onLine);
onMounted(() => {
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
  <div class="bg-blobs" aria-hidden="true">
    <span class="blob b1"></span><span class="blob b2"></span><span class="blob b3"></span>
  </div>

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
  <Toasts />
</template>

<style>
.bg-blobs {
  position: fixed;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  z-index: -1;
}
.blob {
  position: absolute;
  border-radius: 50%;
  filter: blur(90px);
  opacity: 0.38;
  animation: blob-drift 26s ease-in-out infinite alternate;
}
[data-theme='dark'] .blob { opacity: 0.22; }
.b1 { width: 520px; height: 520px; background: #b8a6ff; top: -160px; right: -120px; }
.b2 { width: 440px; height: 440px; background: #ffc2d8; bottom: -160px; left: 18%; animation-delay: -8s; animation-duration: 32s; }
.b3 { width: 360px; height: 360px; background: #a5f0e6; top: 35%; left: -140px; animation-delay: -15s; animation-duration: 38s; }
@keyframes blob-drift {
  0% { transform: translate(0, 0) scale(1); }
  33% { transform: translate(60px, 40px) scale(1.1); }
  66% { transform: translate(-40px, 80px) scale(0.95); }
  100% { transform: translate(30px, -30px) scale(1.05); }
}
</style>
