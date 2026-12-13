<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { Plus, Users, LogIn, Mail, Check, X, ArrowRight } from 'lucide-vue-next';
import { useApp } from '../stores/app.js';
import { useData } from '../stores/data.js';
import { api } from '../lib/api.js';
import Modal from '../components/Modal.vue';
import { confetti } from '../lib/confetti.js';

const app = useApp();
const data = useData();
const router = useRouter();
const EMOJIS = ['🌱', '🏠', '🏃', '💼', '🎓', '👨‍👩‍👧', '🎸', '⚽', '📚', '🚀', '🧘', '🍕'];

const createOpen = ref(false);
const form = ref({ name: '', emoji: '🌱' });
async function create() {
  if (!form.value.name.trim()) return;
  try {
    const g = await api.post('/groups', form.value);
    await data.load('groups');
    createOpen.value = false;
    form.value = { name: '', emoji: '🌱' };
    confetti({ count: 80 });
    router.push(`/groups/${g.id}`);
  } catch (e) { app.error(e); }
}
const joinOpen = ref(false);
const code = ref('');
async function join() {
  let c = code.value.trim();
  const m = c.match(/join\/([\w-]+)/);
  if (m) c = m[1];
  try {
    const g = await api.post('/groups/join', { code: c });
    await data.load('groups');
    joinOpen.value = false;
    app.toast(`Joined ${g.name}!`, 'success', { icon: g.emoji });
    router.push(`/groups/${g.id}`);
  } catch (e) { app.error(e); }
}
async function respond(inv, action) {
  try {
    const r = await api.post(`/invites/${inv.id}/${action}`);
    await Promise.all([data.load('invites'), data.load('groups')]);
    if (action === 'accept') { app.toast(`Welcome to ${inv.name}!`, 'success', { icon: inv.emoji }); router.push(`/groups/${r.group_id}`); }
  } catch (e) { app.error(e); }
}
</script>

<template>
  <div class="page">
    <header class="page-head">
      <div><div class="eyebrow">Plan together, privately</div><h1>Groups</h1></div>
      <span class="spacer"></span>
      <button class="btn" @click="joinOpen = true"><LogIn :size="16" /> Join</button>
      <button class="btn primary" @click="createOpen = true"><Plus :size="17" /> New group</button>
    </header>

    <TransitionGroup name="list" tag="div" class="col invites">
      <div v-for="inv in data.invites" :key="inv.id" class="card invite">
        <span class="g-emoji sm">{{ inv.emoji }}</span>
        <div class="spacer"><div class="bold">{{ inv.invited_by_name }} invited you to {{ inv.name }}</div><div class="tiny faint"><Mail :size="11" style="vertical-align: -1px" /> Invitation</div></div>
        <button class="btn sm ghost" @click="respond(inv, 'decline')"><X :size="15" /> Decline</button>
        <button class="btn sm primary" @click="respond(inv, 'accept')"><Check :size="15" /> Join</button>
      </div>
    </TransitionGroup>

    <div class="group-grid stagger">
      <router-link v-for="(g, i) in data.groups" :key="g.id" :to="`/groups/${g.id}`" class="card group hover" :style="{ '--i': i, '--c': g.my_color }">
        <span class="g-emoji">{{ g.emoji }}</span>
        <div class="g-body">
          <h2>{{ g.name }}</h2>
          <div class="small muted"><Users :size="13" style="vertical-align: -2px" /> {{ g.member_count }} member{{ g.member_count > 1 ? 's' : '' }} · {{ g.role === 'owner' ? 'Owner' : 'Member' }}</div>
        </div>
        <ArrowRight :size="18" class="arrow" />
      </router-link>
    </div>

    <div v-if="!data.groups.length && !data.invites.length" class="empty card">
      <span class="emoji">🤝</span>
      <h3>Better together</h3>
      <p class="small">Create a group for your household, team or running club. Everyone decides what they share on the group calendar.</p>
      <div class="row" style="justify-content: center; margin-top: 14px"><button class="btn" @click="joinOpen = true">Join with a code</button><button class="btn primary" @click="createOpen = true">Create a group</button></div>
    </div>

    <Modal :open="createOpen" title="New group" @close="createOpen = false">
      <div class="emoji-row"><button v-for="e in EMOJIS" :key="e" class="emo" :class="{ active: form.emoji === e }" @click="form.emoji = e">{{ e }}</button></div>
      <div class="field"><label>Group name</label><input class="input" v-model="form.name" placeholder="e.g. Flatmates, Design team" @keydown.enter="create" /></div>
      <template #footer><button class="btn ghost" @click="createOpen = false">Cancel</button><button class="btn primary" :disabled="!form.name.trim()" @click="create">Create</button></template>
    </Modal>
    <Modal :open="joinOpen" title="Join a group" :width="420" @close="joinOpen = false">
      <div class="field"><label>Invite code or link</label><input class="input" v-model="code" placeholder="Paste the invite link or code" @keydown.enter="join" /></div>
      <template #footer><button class="btn ghost" @click="joinOpen = false">Cancel</button><button class="btn primary" :disabled="!code.trim()" @click="join">Join</button></template>
    </Modal>
  </div>
</template>

<style scoped>
.invites { position: relative; gap: 10px; margin-bottom: 18px; }
.invite { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; border-color: color-mix(in srgb, var(--pink) 40%, transparent); background: linear-gradient(90deg, rgba(255, 107, 157, 0.08), var(--surface) 60%); animation: pop 0.5s var(--ease-spring); }
.group-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px; }
.group { display: flex; align-items: center; gap: 16px; color: var(--text); position: relative; overflow: hidden; }
.group::after { content: ''; position: absolute; inset: auto -40px -60px auto; width: 140px; height: 140px; border-radius: 50%; background: var(--c); opacity: 0.1; transition: transform 0.6s var(--ease-out); }
.group:hover::after { transform: scale(1.5); }
.g-emoji { width: 60px; height: 60px; border-radius: 20px; display: grid; place-items: center; font-size: 30px; background: var(--surface-2); flex: none; transition: transform 0.5s var(--ease-spring); }
.g-emoji.sm { width: 44px; height: 44px; font-size: 22px; border-radius: 14px; }
.group:hover .g-emoji { transform: rotate(-10deg) scale(1.08); }
.g-body { flex: 1; min-width: 0; }
.g-body h2 { font-size: 18px; margin-bottom: 3px; }
.arrow { color: var(--text-3); transition: transform 0.3s var(--ease-out), color 0.2s; }
.group:hover .arrow { transform: translateX(4px); color: var(--primary); }
.emoji-row { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; }
.emo { aspect-ratio: 1; border: none; border-radius: 12px; background: var(--surface-2); font-size: 22px; cursor: pointer; transition: transform 0.3s var(--ease-spring); }
.emo:hover { transform: scale(1.12); }
.emo.active { background: var(--primary-soft); box-shadow: inset 0 0 0 2px var(--primary); }
</style>
