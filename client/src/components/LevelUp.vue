<script setup>
import { watch } from 'vue';
import { useApp } from '../stores/app.js';
import { confetti } from '../lib/confetti.js';
const app = useApp();
watch(() => app.levelUp, (lvl) => {
  if (!lvl) return;
  setTimeout(() => confetti({ count: 160, y: innerHeight * 0.45 }), 250);
  setTimeout(() => (app.levelUp = null), 3600);
});
</script>
<template>
  <Teleport to="body">
    <Transition name="lvl">
      <div v-if="app.levelUp" class="lvl-wrap" @click="app.levelUp = null">
        <div class="lvl-card">
          <div class="rays"></div>
          <div class="medal"><span>{{ app.levelUp }}</span></div>
          <h2>Level up!</h2>
          <p class="muted">You reached level {{ app.levelUp }}. Keep the momentum going.</p>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
<style scoped>
.lvl-wrap { position: fixed; inset: 0; z-index: 300; display: grid; place-items: center; background: rgba(20, 19, 17, 0.35); backdrop-filter: blur(4px); }
.lvl-card { position: relative; text-align: center; padding: 40px 50px; background: var(--surface); border-radius: var(--r-xl); border: 1px solid var(--border); box-shadow: var(--shadow-lg); overflow: hidden; }
.rays { position: absolute; inset: -50%; background: repeating-conic-gradient(from 0deg, transparent 0 10deg, var(--primary-soft) 10deg 20deg); animation: spin 18s linear infinite; }
.medal { position: relative; width: 110px; height: 110px; margin: 0 auto 18px; border-radius: 50%; background: var(--primary); display: grid; place-items: center; animation: medal 0.9s var(--ease-spring); }
.medal span { color: var(--on-primary); font-size: 44px; font-weight: 650; }
.lvl-card h2 { position: relative; font-size: 28px; }
.lvl-card p { position: relative; margin-top: 6px; }
@keyframes medal { 0% { transform: scale(0) rotate(-180deg); } 100% { transform: scale(1) rotate(0); } }
.lvl-enter-active { transition: opacity 0.3s; }
.lvl-enter-active .lvl-card { animation: modal-in 0.6s var(--ease-spring); }
.lvl-leave-active { transition: opacity 0.3s; }
.lvl-enter-from, .lvl-leave-to { opacity: 0; }
</style>
