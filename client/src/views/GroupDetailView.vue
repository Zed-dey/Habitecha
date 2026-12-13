<script setup>
import { ref, computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Copy, Check, Mail, Link2, RefreshCw, LogOut, Trash2, Shield, Crown, CalendarDays, Users, Eye, X, Pencil } from 'lucide-vue-next';
import { useApp } from '../stores/app.js';
import { useData } from '../stores/data.js';
import { api } from '../lib/api.js';
import Segmented from '../components/Segmented.vue';
import Avatar from '../components/Avatar.vue';
import CalendarView from './CalendarView.vue';

const app = useApp();
const data = useData();
const route = useRoute();
const router = useRouter();
const group = ref(null);
const tab = ref('calendar');

async function load() {
  try {
    group.value = await api.get(`/groups/${route.params.id}`);
  } catch (e) {
    app.error(e);
    router.replace('/groups');
  }
}
watch(() => route.params.id, (id) => id && load(), { immediate: true });
// Live: membership or sharing changed elsewhere
watch(() => data.groups, () => route.params.id && load());

const isOwner = computed(() => group.value?.me?.role === 'owner');
const link = computed(() => `${location.origin}/join/${group.value?.invite_code}`);
const copied = ref(false);
async function copy() {
  try {
    await navigator.clipboard.writeText(link.value);
  } catch {
    prompt('Copy this invite link', link.value);
  }
  copied.value = true;
  setTimeout(() => (copied.value = false), 1800);
}
async function share() {
  if (navigator.share) navigator.share({ title: `Join ${group.value.name} on Habitecha`, url: link.value }).catch(() => {});
  else copy();
}
async function regenerate() {
  if (!confirm('Reset the invite link? The old one stops working.')) return;
  try { const r = await api.post(`/groups/${group.value.id}/regenerate-code`); group.value.invite_code = r.invite_code; } catch (e) { app.error(e); }
}
const email = ref('');
async function invite() {
  try {
    await api.post(`/groups/${group.value.id}/invites`, { email: email.value });
    app.toast(`Invite saved for ${email.value}. They'll see it when they sign in, or send them the link.`, 'success', { icon: '✉️', duration: 5000 });
    email.value = '';
    load();
  } catch (e) { app.error(e); }
}
async function cancelInvite(inv) {
  try { await api.del(`/groups/${group.value.id}/invites/${inv.id}`); load(); } catch (e) { app.error(e); }
}

const SHARE = [
  { key: 'share_events', label: 'Events', desc: 'Meetings and appointments', icon: '📅' },
  { key: 'share_blocks', label: 'Time blocks', desc: 'Scheduled task time', icon: '🧱' },
  { key: 'share_focus', label: 'Focus sessions', desc: 'When you are heads-down', icon: '🎧' },
  { key: 'share_workouts', label: 'Workouts', desc: 'Runs, rides and gym sessions', icon: '🏃' },
];
async function setShare(key, value) {
  const prev = group.value.me[key];
  group.value.me[key] = value;
  try { await api.patch(`/groups/${group.value.id}/me`, { [key]: value }); } catch (e) { group.value.me[key] = prev; app.error(e); }
}
const COLORS = ['#7c5cff', '#ff6b9d', '#22c55e', '#f59e0b', '#06b6d4', '#ef4444', '#8b5cf6', '#14b8a6', '#eab308', '#3b82f6'];
async function removeMember(m) {
  const self = m.id === app.user.id;
  if (!confirm(self ? `Leave ${group.value.name}?` : `Remove ${m.name} from the group?`)) return;
  try {
    await api.del(`/groups/${group.value.id}/members/${self ? 'me' : m.id}`);
    await data.load('groups');
    if (self) router.replace('/groups');
    else load();
  } catch (e) { app.error(e); }
}
async function destroy() {
  if (!confirm(`Delete ${group.value.name} for everyone? This can't be undone.`)) return;
  try { await api.del(`/groups/${group.value.id}`); await data.load('groups'); router.replace('/groups'); } catch (e) { app.error(e); }
}
const renaming = ref(false);
const newName = ref('');
async function rename() {
  try { await api.patch(`/groups/${group.value.id}`, { name: newName.value }); renaming.value = false; load(); data.load('groups'); } catch (e) { app.error(e); }
}
const sharingCount = computed(() => SHARE.filter((s) => group.value?.me?.[s.key]).length);
</script>

<template>
  <div class="page" v-if="group">
    <header class="page-head">
      <span class="g-emoji">{{ group.emoji }}</span>
      <div>
        <div class="eyebrow">{{ group.members.length }} members · {{ group.members.filter((m) => m.online).length }} online</div>
        <h1 v-if="!renaming">{{ group.name }} <button v-if="isOwner" class="btn icon sm ghost" @click="renaming = true; newName = group.name"><Pencil :size="15" /></button></h1>
        <div v-else class="row"><input class="input" v-model="newName" @keydown.enter="rename" /><button class="btn sm primary" @click="rename">Save</button></div>
      </div>
      <span class="spacer"></span>
      <Segmented v-model="tab" :options="[{ value: 'calendar', label: 'Calendar' }, { value: 'members', label: 'Members' }, { value: 'sharing', label: 'My sharing' }]" />
    </header>

    <Transition name="slide-up">
      <div v-if="sharingCount === 0 && tab !== 'sharing'" class="card nudge row">
        <Eye :size="18" /> <span class="small">You're not sharing anything with this group yet. Others only see what you choose.</span>
        <span class="spacer"></span><button class="btn sm soft" @click="tab = 'sharing'">Choose what to share</button>
      </div>
    </Transition>

    <Transition name="fade" mode="out-in">
      <CalendarView v-if="tab === 'calendar'" key="c" :group-id="group.id" embedded />

      <div v-else-if="tab === 'members'" key="m" class="grid cols-2">
        <section class="card">
          <div class="card-title"><Users :size="17" /> Members</div>
          <TransitionGroup name="list" tag="div" class="col member-list">
            <div v-for="m in group.members" :key="m.id" class="member">
              <Avatar :name="m.name" :color="m.color" :size="40" :online="m.online" />
              <div class="spacer">
                <div class="bold">{{ m.name }} <span v-if="m.id === app.user.id" class="faint small">(you)</span></div>
                <div class="tiny faint">{{ [m.share_events && 'events', m.share_blocks && 'blocks', m.share_focus && 'focus', m.share_workouts && 'workouts'].filter(Boolean).join(', ') || 'not sharing yet' }}{{ m.busy_only ? ' · busy only' : '' }}</div>
              </div>
              <span v-if="m.role === 'owner'" class="chip amber"><Crown :size="12" />Owner</span>
              <button v-if="isOwner && m.id !== app.user.id" class="btn icon sm ghost danger" title="Remove" @click="removeMember(m)"><X :size="15" /></button>
            </div>
          </TransitionGroup>
        </section>
        <section class="card">
          <div class="card-title"><Link2 :size="17" /> Invite people</div>
          <div class="link-box">
            <span class="link-text">{{ link }}</span>
            <button class="btn sm" :class="{ primary: copied }" @click="copy">
              <Transition name="scale" mode="out-in"><Check v-if="copied" :size="15" key="c" /><Copy v-else :size="15" key="x" /></Transition>
              {{ copied ? 'Copied!' : 'Copy' }}
            </button>
          </div>
          <div class="row" style="gap: 8px; margin-top: 8px">
            <button class="btn sm ghost" @click="share">Share…</button>
            <button v-if="isOwner" class="btn sm ghost" @click="regenerate"><RefreshCw :size="14" /> Reset link</button>
          </div>
          <div class="field" style="margin-top: 18px">
            <label>Invite by email</label>
            <div class="row" style="gap: 8px"><input class="input" type="email" v-model="email" placeholder="friend@example.com" @keydown.enter="invite" /><button class="btn primary" :disabled="!email" @click="invite"><Mail :size="16" /></button></div>
            <p class="tiny faint">They'll see the invite when they sign in with this email. No email is sent, so share the link too.</p>
          </div>
          <TransitionGroup v-if="group.invites.length" name="list" tag="div" class="col" style="gap: 6px; margin-top: 12px">
            <div v-for="inv in group.invites" :key="inv.id" class="row pending"><Mail :size="14" class="faint" /><span class="small spacer">{{ inv.email }}</span><span class="tiny faint">pending</span><button class="btn icon sm ghost" @click="cancelInvite(inv)"><X :size="14" /></button></div>
          </TransitionGroup>
        </section>
      </div>

      <div v-else key="s" class="grid cols-2">
        <section class="card span-2">
          <div class="card-title"><Shield :size="17" /> What you share with {{ group.name }}</div>
          <p class="small muted" style="margin: -6px 0 16px">Off by default. Mark any single event as private to keep it off every group calendar.</p>
          <div class="share-grid">
            <button v-for="s in SHARE" :key="s.key" class="share-opt" :class="{ on: group.me[s.key] }" @click="setShare(s.key, !group.me[s.key])">
              <span class="so-icon">{{ s.icon }}</span>
              <span class="so-text"><span class="bold">{{ s.label }}</span><span class="tiny faint">{{ s.desc }}</span></span>
              <span class="switch" :class="{ on: group.me[s.key] }"></span>
            </button>
          </div>
          <div class="busy row">
            <button class="switch" :class="{ on: group.me.busy_only }" @click="setShare('busy_only', !group.me.busy_only)"></button>
            <div><div class="bold small">Show as busy only</div><div class="tiny faint">Others see “Busy” instead of titles.</div></div>
          </div>
          <div class="field" style="margin-top: 16px">
            <label>Your colour in this group</label>
            <div class="row wrap" style="gap: 8px"><button v-for="c in COLORS" :key="c" class="swatch" :class="{ active: group.me.color === c }" :style="{ background: c }" @click="setShare('color', c)"></button></div>
          </div>
        </section>
        <section class="card span-2 danger-zone row wrap">
          <button class="btn danger" @click="removeMember({ id: app.user.id })"><LogOut :size="16" /> Leave group</button>
          <button v-if="isOwner" class="btn danger" @click="destroy"><Trash2 :size="16" /> Delete group</button>
        </section>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.g-emoji { width: 62px; height: 62px; border-radius: 20px; display: grid; place-items: center; font-size: 32px; background: var(--surface); box-shadow: var(--shadow); animation: float 4s ease-in-out infinite; }
.nudge { margin-bottom: 16px; padding: 12px 16px; color: var(--primary); background: color-mix(in srgb, var(--violet) 7%, var(--surface)); flex-wrap: wrap; }
.nudge .small { color: var(--text-2); }
.member-list { position: relative; gap: 4px; }
.member { display: flex; align-items: center; gap: 12px; padding: 8px; border-radius: 12px; transition: background 0.2s; }
.member:hover { background: var(--surface-2); }
.link-box { display: flex; align-items: center; gap: 8px; padding: 6px 6px 6px 12px; border-radius: 12px; background: var(--surface-2); }
.link-text { flex: 1; font-size: 13px; font-weight: 600; color: var(--text-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pending { gap: 8px; padding: 4px 0; }
.share-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
.share-opt { display: flex; align-items: center; gap: 12px; padding: 14px; border-radius: 16px; border: 1.5px solid var(--border); background: var(--surface); cursor: pointer; text-align: left; transition: all 0.35s var(--ease-out); }
.share-opt:hover { transform: translateY(-2px); box-shadow: var(--shadow-sm); }
.share-opt.on { border-color: var(--primary); background: var(--primary-soft); }
.so-icon { font-size: 24px; transition: transform 0.4s var(--ease-spring); }
.share-opt.on .so-icon { transform: scale(1.15) rotate(-8deg); }
.so-text { flex: 1; display: flex; flex-direction: column; }
.share-opt .switch { pointer-events: none; }
.busy { gap: 12px; margin-top: 16px; padding: 14px; border-radius: 16px; background: var(--surface-2); }
.swatch { width: 30px; height: 30px; border-radius: 50%; border: 3px solid var(--surface); box-shadow: 0 0 0 1px var(--border); cursor: pointer; transition: transform 0.3s var(--ease-spring); }
.swatch.active { transform: scale(1.2); box-shadow: 0 0 0 2px var(--text); }
.danger-zone { gap: 10px; }
@media (max-width: 860px) { .share-grid { grid-template-columns: 1fr; } }
</style>
