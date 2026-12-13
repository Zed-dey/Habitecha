<script setup>
import { ref, computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { CheckSquare, CalendarDays, Sparkles, HeartPulse, Timer, Users, ArrowRight } from 'lucide-vue-next';
import { useApp } from '../stores/app.js';

const route = useRoute();
const router = useRouter();
const app = useApp();
const isRegister = computed(() => route.path === '/register');
const form = ref({ name: '', email: '', password: '' });
const busy = ref(false);
const error = ref('');
const shake = ref(false);

async function submit() {
  busy.value = true;
  error.value = '';
  try {
    if (isRegister.value) await app.register(form.value.name, form.value.email, form.value.password);
    else await app.login(form.value.email, form.value.password);
    router.replace(route.query.next || '/');
  } catch (e) {
    error.value = e.message;
    shake.value = false;
    requestAnimationFrame(() => (shake.value = true));
  } finally {
    busy.value = false;
  }
}

const orbit = [
  { icon: CheckSquare, c: 'var(--text-2)' }, { icon: CalendarDays, c: 'var(--text-2)' }, { icon: Sparkles, c: 'var(--text-2)' },
  { icon: HeartPulse, c: 'var(--text-2)' }, { icon: Timer, c: 'var(--text-2)' }, { icon: Users, c: 'var(--text-2)' },
];
</script>

<template>
  <div class="auth">
    <section class="hero">
      <div class="orbit">
        <div class="core"><img src="/favicon.svg" alt="" /></div>
        <div class="ring r1">
          <span v-for="(o, i) in orbit" :key="i" class="planet" :style="{ '--i': i, '--c': o.c }">
            <component :is="o.icon" :size="20" />
          </span>
        </div>
      </div>
      <h1 class="hero-title">Plan. Do. <span class="faint">Review.</span></h1>
      <p class="hero-sub">Tasks, calendar, habits, health and focus in one calm place, and insights that show how they connect.</p>
    </section>

    <section class="panel">
      <div class="form-card card" :class="{ shake }" @animationend="shake = false">
        <div class="brand row"><img src="/favicon.svg" width="34" height="34" alt="" /><span class="bold">Habitecha</span></div>
        <Transition name="swap" mode="out-in">
          <div :key="isRegister">
            <h2>{{ isRegister ? 'Create your account' : 'Welcome back' }}</h2>
            <p class="muted small mt">{{ isRegister ? 'Free, private, and synced across your devices.' : 'Sign in to pick up where you left off.' }}</p>
          </div>
        </Transition>
        <form class="col form" @submit.prevent="submit">
          <Transition name="collapse">
            <div v-if="isRegister">
              <div style="min-height: 0; overflow: hidden">
                <div class="field"><label>Name</label><input class="input" v-model="form.name" autocomplete="name" placeholder="Alex Rivera" required /></div>
              </div>
            </div>
          </Transition>
          <div class="field"><label>Email</label><input class="input" type="email" v-model="form.email" autocomplete="email" placeholder="you@example.com" required /></div>
          <div class="field"><label>Password</label><input class="input" type="password" v-model="form.password" :autocomplete="isRegister ? 'new-password' : 'current-password'" placeholder="At least 8 characters" required minlength="8" /></div>
          <Transition name="slide-up"><p v-if="error" class="err small">{{ error }}</p></Transition>
          <button class="btn primary lg block" :disabled="busy">
            <span v-if="busy" class="spinner"></span>
            <template v-else>{{ isRegister ? 'Get started' : 'Sign in' }} <ArrowRight :size="17" /></template>
          </button>
        </form>
        <p class="small muted switch-link">
          <template v-if="isRegister">Already have an account? <router-link :to="{ path: '/login', query: route.query }">Sign in</router-link></template>
          <template v-else>New here? <router-link :to="{ path: '/register', query: route.query }">Create an account</router-link></template>
        </p>
      </div>
    </section>
  </div>
</template>

<style scoped>
.auth { min-height: 100vh; display: grid; grid-template-columns: 1.1fr 1fr; }
.hero { display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; padding: 40px; gap: 18px; }
.hero-title { font-size: 52px; letter-spacing: -0.04em; animation: rise-in 0.8s var(--ease-out) 0.2s both; }
.hero-sub { max-width: 420px; color: var(--text-2); font-size: 17px; animation: rise-in 0.8s var(--ease-out) 0.35s both; }
.orbit { position: relative; width: 300px; height: 300px; margin-bottom: 10px; animation: rise-in 1s var(--ease-out) both; }
.core { position: absolute; inset: 0; margin: auto; width: 96px; height: 96px; display: grid; place-items: center; animation: float 4s ease-in-out infinite; }
.core img { width: 96px; height: 96px;  }
.ring { position: absolute; inset: 0; border-radius: 50%; border: 1.5px dashed var(--border-strong); animation: spin 40s linear infinite; }
.planet {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 48px;
  height: 48px;
  margin: -24px;
  border-radius: 16px;
  display: grid;
  place-items: center;
  background: var(--surface);
  color: var(--c);
  box-shadow: var(--shadow);
  transform: rotate(calc(var(--i) * 60deg)) translateY(-150px) rotate(calc(var(--i) * -60deg));
}
.planet svg { animation: spin 40s linear infinite reverse; }
.panel { display: grid; place-items: center; padding: 24px; }
.form-card { width: min(420px, 100%); padding: 32px; box-shadow: var(--shadow-lg); animation: rise-in 0.7s var(--ease-out) 0.15s both; }
.form-card.shake { animation: shake 0.45s; }
@keyframes shake { 20%, 60% { transform: translateX(-8px); } 40%, 80% { transform: translateX(8px); } }
.brand { margin-bottom: 22px; font-size: 18px; }
.mt { margin-top: 4px; }
.form { margin-top: 22px; gap: 14px; }
.err { color: var(--red); font-weight: 600; }
.switch-link { text-align: center; margin-top: 18px; }
.spinner { width: 18px; height: 18px; border: 2px solid color-mix(in srgb, currentColor 35%, transparent); border-top-color: currentColor; border-radius: 50%; animation: spin 0.7s linear infinite; }
.swap-enter-active, .swap-leave-active { transition: all 0.25s var(--ease-out); }
.swap-enter-from { opacity: 0; transform: translateY(8px); }
.swap-leave-to { opacity: 0; transform: translateY(-8px); }
@media (max-width: 900px) {
  .auth { grid-template-columns: 1fr; }
  .hero { padding: 40px 20px 0; }
  .hero-title { font-size: 34px; }
  .orbit { transform: scale(0.62); margin: -50px 0 -60px; }
  .hero-sub { font-size: 15px; }
}
</style>
