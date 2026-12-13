<script setup>
import { ref, onMounted, computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { User, Target, Palette, Smartphone, Plug, Database, LogOut, Copy, Trash2, RefreshCw, Check, KeyRound, Wand2, Sun, Moon } from 'lucide-vue-next';
import { useApp } from '../stores/app.js';
import { useData } from '../stores/data.js';
import { api } from '../lib/api.js';
import { relDay, localDate } from '../lib/date.js';
import Avatar from '../components/Avatar.vue';
import Segmented from '../components/Segmented.vue';

const app = useApp();
const data = useData();
const route = useRoute();
const router = useRouter();
const COLORS = ['#7069c9', '#c2667f', '#4f9a6e', '#c98a2e', '#3f8f9c', '#c4544d', '#8a74c4', '#4a9a8c'];

const profile = ref({});
const resetProfile = () => {
  const u = app.user;
  profile.value = { name: u.name, color: u.color, step_goal: u.step_goal, water_goal_ml: u.water_goal_ml, focus_minutes: u.focus_minutes, break_minutes: u.break_minutes, glass_ml: u.glass_ml || 250, bottle_ml: u.bottle_ml || 500 };
};
resetProfile();
const saving = ref(false);
async function setWeekStart(v) {
  try { await app.updateMe({ week_start: v }); } catch (e) { app.error(e); }
}
async function saveProfile() {
  saving.value = true;
  try {
    await app.updateMe({ ...profile.value, step_goal: Number(profile.value.step_goal), water_goal_ml: Number(profile.value.water_goal_ml), focus_minutes: Number(profile.value.focus_minutes), break_minutes: Number(profile.value.break_minutes), glass_ml: Number(profile.value.glass_ml), bottle_ml: Number(profile.value.bottle_ml) });
    app.toast('Settings saved', 'success');
    app.loadStats();
  } catch (e) { app.error(e); } finally { saving.value = false; }
}
const dirty = computed(() => Object.keys(profile.value).some((k) => String(profile.value[k]) !== String(app.user[k])));

const password = ref('');
async function changePassword() {
  try { await app.updateMe({ password: password.value }); password.value = ''; app.toast('Password updated', 'success'); } catch (e) { app.error(e); }
}

// ---------- Tokens (iPhone steps) ----------
const newToken = ref(null);
const copied = ref('');
async function createToken() {
  try {
    newToken.value = await api.post('/tokens', { name: 'iPhone steps' });
    await data.load('tokens');
  } catch (e) { app.error(e); }
}
async function revoke(tk) {
  if (!confirm(`Revoke “${tk.name}”? The shortcut using it will stop syncing.`)) return;
  try { await api.del(`/tokens/${tk.id}`); await data.load('tokens'); } catch (e) { app.error(e); }
}
async function copy(text, key) {
  try { await navigator.clipboard.writeText(text); } catch { prompt('Copy', text); }
  copied.value = key;
  setTimeout(() => (copied.value = ''), 1600);
}
const endpoint = computed(() => `${location.origin}/api/steps`);
const curl = computed(() => `curl -X POST ${endpoint.value} \\\n  -H "Authorization: Bearer ${newToken.value?.token || '<token>'}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"date": "${localDate()}", "steps": 8421}'`);

// ---------- Integrations ----------
const icsUrl = ref('');
const busy = ref('');
async function connect(provider) {
  try { const { url } = await api.get(`/integrations/${provider}/start`); location.href = url; } catch (e) { app.error(e); }
}
async function sync(provider) {
  busy.value = provider;
  try { const r = await api.post(`/integrations/${provider}/sync`); app.toast(`Synced ${r.imported} item${r.imported === 1 ? '' : 's'}`, 'success'); await data.load('integrations'); } catch (e) { app.error(e); } finally { busy.value = ''; }
}
async function disconnect(provider) {
  try { await api.del(`/integrations/${provider}`); await data.load('integrations'); } catch (e) { app.error(e); }
}
async function saveIcs() {
  busy.value = 'ics';
  try {
    const r = await api.put('/integrations/ics', { url: icsUrl.value });
    app.toast(`Imported ${r.imported} events`, 'success', { icon: '📅' });
    icsUrl.value = '';
    await data.load('integrations');
    data.reloadEvents();
  } catch (e) { app.error(e); } finally { busy.value = ''; }
}

// ---------- Sample data ----------
async function seed() {
  if (!confirm('Add about six weeks of sample tasks, habits, steps, focus sessions and more to your account?')) return;
  busy.value = 'seed';
  try { await api.post('/demo/seed'); await data.refresh('*'); await data.init(); app.toast('Sample data loaded. Explore away!', 'success', { icon: '🎁' }); router.push('/'); } catch (e) { app.error(e); } finally { busy.value = ''; }
}
async function wipe() {
  if (!confirm('Delete ALL your tasks, events, habits, goals, health logs, focus sessions, reviews and journal entries? Groups are kept.')) return;
  busy.value = 'wipe';
  try { await api.post('/demo/reset'); await data.init(); app.toast('Your data was cleared', 'info'); } catch (e) { app.error(e); } finally { busy.value = ''; }
}
function logout() {
  app.logout();
  router.push('/login');
}

onMounted(async () => {
  await Promise.all([data.load('tokens'), data.load('integrations')]).catch(() => {});
  if (route.query.connected) app.toast(`${route.query.connected === 'google' ? 'Google Calendar' : 'Strava'} connected`, 'success', { icon: '🔌' });
  if (route.query.error) app.toast(`Connection failed: ${route.query.error}`, 'error');
  if (route.hash) setTimeout(() => document.querySelector(route.hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
});
const fmtSync = (meta) => (meta?.last_sync ? `Last synced ${relDay(localDate(new Date(meta.last_sync))).toLowerCase()}` : 'Not synced yet');
</script>

<template>
  <div class="page settings">
    <header class="page-head"><div><div class="eyebrow">Make it yours</div><h1>Settings</h1></div></header>

    <div class="col stagger" style="gap: 18px">
      <section class="card" style="--i: 0">
        <div class="card-title"><span class="icon-bubble"><User :size="17" /></span> Profile</div>
        <div class="row profile-row">
          <Avatar :name="profile.name" :color="profile.color" :size="64" />
          <div class="col" style="flex: 1; gap: 10px">
            <div class="field"><label>Name</label><input class="input" v-model="profile.name" /></div>
            <div class="row wrap" style="gap: 8px"><button v-for="c in COLORS" :key="c" class="swatch" :class="{ active: profile.color === c }" :style="{ background: c }" @click="profile.color = c"></button></div>
          </div>
        </div>
        <p class="tiny faint" style="margin-top: 10px">{{ app.user.email }}</p>
      </section>

      <section id="goals" class="card" style="--i: 1">
        <div class="card-title"><span class="icon-bubble"><Target :size="17" /></span> Daily goals &amp; timer</div>
        <div class="grid-2">
          <div class="field"><label>Step goal</label><input class="input" type="number" min="0" step="500" v-model="profile.step_goal" /></div>
          <div class="field"><label>Water goal (ml)</label><input class="input" type="number" min="0" step="250" v-model="profile.water_goal_ml" /></div>
          <div class="field"><label>A glass is (ml)</label><input class="input" type="number" min="50" max="2000" step="10" v-model="profile.glass_ml" /></div>
          <div class="field"><label>A bottle is (ml)</label><input class="input" type="number" min="100" max="3000" step="50" v-model="profile.bottle_ml" /></div>
          <div class="field"><label>Focus length (min)</label><input class="input" type="number" min="5" max="180" v-model="profile.focus_minutes" /></div>
          <div class="field"><label>Break length (min)</label><input class="input" type="number" min="1" max="60" v-model="profile.break_minutes" /></div>
        </div>
      </section>

      <Transition name="slide-up">
        <div v-if="dirty" class="save-bar glass">
          <span class="small bold">Unsaved changes</span><span class="spacer"></span>
          <button class="btn sm ghost" @click="resetProfile">Discard</button>
          <button class="btn sm primary" :disabled="saving" @click="saveProfile"><Check :size="15" /> Save</button>
        </div>
      </Transition>

      <section class="card" style="--i: 2">
        <div class="card-title"><span class="icon-bubble"><Palette :size="17" /></span> Appearance</div>
        <div class="theme-pick">
          <button class="theme-opt light" :class="{ active: app.theme === 'light' }" @click="app.theme !== 'light' && app.toggleTheme()"><Sun :size="18" /> Light</button>
          <button class="theme-opt dark" :class="{ active: app.theme === 'dark' }" @click="app.theme !== 'dark' && app.toggleTheme()"><Moon :size="18" /> Dark</button>
        </div>
        <div class="field week-start">
          <label>Week starts on</label>
          <Segmented :model-value="app.user?.week_start ?? 0" :options="[{ value: 0, label: 'Sunday' }, { value: 1, label: 'Monday' }]" @update:model-value="setWeekStart" />
          <span class="tiny faint">Used by the calendar and for weekly habit targets.</span>
        </div>
      </section>

      <section id="steps" class="card" style="--i: 3">
        <div class="card-title"><span class="icon-bubble"><Smartphone :size="17" /></span> iPhone step sync</div>
        <p class="small muted">Web apps can't read Apple Health directly, so an iOS Shortcut sends your steps here a few times a day.</p>
        <ol class="steps-guide">
          <li>Create a personal token below and copy it.</li>
          <li>In the <b>Shortcuts</b> app, make a shortcut: <b>Find Health Samples</b> (Steps, last 7 days) → <b>Calculate Statistics</b> (sum per day) → <b>Get Contents of URL</b>.</li>
          <li>Set the URL to <code>{{ endpoint }}</code>, method <b>POST</b>, header <code>Authorization: Bearer &lt;token&gt;</code>, and a JSON body like <code>{"date": "YYYY-MM-DD", "steps": 8421}</code> (or a list of those).</li>
          <li>Under <b>Automation</b>, add a <b>Time of Day</b> trigger (e.g. 9am, 1pm, 6pm, 10pm) with <b>Run Immediately</b> on.</li>
        </ol>
        <p class="tiny faint">Tip: iPhone and Apple Watch both count steps; compare with the Health app's total and filter by source if the numbers look doubled. Runs on a locked phone may not read Health data, which is why several runs a day help.</p>
        <Transition name="collapse">
          <div v-if="newToken"><div class="token-box">
            <div class="small bold">Your new token. Copy it now: it won't be shown again.</div>
            <div class="row code-row"><code class="token">{{ newToken.token }}</code><button class="btn sm" @click="copy(newToken.token, 'tok')"><Check v-if="copied === 'tok'" :size="14" /><Copy v-else :size="14" /></button></div>
            <div class="small bold" style="margin-top: 8px">Test it from a terminal</div>
            <div class="row code-row"><pre class="curl">{{ curl }}</pre><button class="btn sm" @click="copy(curl, 'curl')"><Check v-if="copied === 'curl'" :size="14" /><Copy v-else :size="14" /></button></div>
          </div></div>
        </Transition>
        <div class="row wrap" style="gap: 8px; margin-top: 12px">
          <button class="btn primary" @click="createToken"><KeyRound :size="16" /> Create token</button>
        </div>
        <TransitionGroup name="list" tag="div" class="col token-list">
          <div v-for="tk in data.tokens" :key="tk.id" class="row token-row">
            <KeyRound :size="15" class="faint" />
            <div class="spacer"><div class="small bold">{{ tk.name }} <code class="tiny">{{ tk.prefix }}…</code></div><div class="tiny faint">{{ tk.last_used_at ? `Last used ${relDay(localDate(new Date(tk.last_used_at))).toLowerCase()}` : 'Never used' }}</div></div>
            <button class="btn sm ghost danger" @click="revoke(tk)">Revoke</button>
          </div>
        </TransitionGroup>
      </section>

      <section class="card" style="--i: 4">
        <div class="card-title"><span class="icon-bubble"><Plug :size="17" /></span> Integrations</div>
        <div class="col integ-list" v-if="data.integrations">
          <div class="integ">
            <span class="i-logo">📆</span>
            <div class="spacer"><div class="bold">Google Calendar</div><div class="tiny faint">{{ data.integrations.google.connected ? fmtSync(data.integrations.google.meta) : data.integrations.google.configured ? 'Import events from your primary calendar' : 'Needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET on the server' }}</div></div>
            <template v-if="data.integrations.google.connected">
              <button class="btn sm" :disabled="busy === 'google'" @click="sync('google')"><RefreshCw :size="14" :class="{ spin: busy === 'google' }" /> Sync</button>
              <button class="btn sm ghost" @click="disconnect('google')">Disconnect</button>
            </template>
            <button v-else class="btn sm primary" :disabled="!data.integrations.google.configured" @click="connect('google')">Connect</button>
          </div>
          <div class="integ col-on-mobile">
            <span class="i-logo">🍎</span>
            <div class="spacer"><div class="bold">Apple Calendar &amp; other calendars</div><div class="tiny faint">{{ data.integrations.ics.connected ? fmtSync(data.integrations.ics.meta) : 'In Calendar on iPhone/Mac, share a calendar as Public and paste its webcal:// link' }}</div></div>
            <template v-if="data.integrations.ics.connected">
              <button class="btn sm" :disabled="busy === 'ics'" @click="sync('ics')"><RefreshCw :size="14" :class="{ spin: busy === 'ics' }" /> Sync</button>
              <button class="btn sm ghost" @click="disconnect('ics')">Remove</button>
            </template>
            <div v-else class="row" style="gap: 6px; min-width: 260px"><input class="input" v-model="icsUrl" placeholder="webcal://… or https://….ics" /><button class="btn sm primary" :disabled="!icsUrl || busy === 'ics'" @click="saveIcs">Add</button></div>
          </div>
          <div class="integ">
            <span class="i-logo">🧡</span>
            <div class="spacer"><div class="bold">Strava</div><div class="tiny faint">{{ data.integrations.strava.connected ? fmtSync(data.integrations.strava.meta) : data.integrations.strava.configured ? 'Import your workouts from the last 60 days' : 'Needs STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET on the server' }}</div></div>
            <template v-if="data.integrations.strava.connected">
              <button class="btn sm" :disabled="busy === 'strava'" @click="sync('strava')"><RefreshCw :size="14" :class="{ spin: busy === 'strava' }" /> Sync</button>
              <button class="btn sm ghost" @click="disconnect('strava')">Disconnect</button>
            </template>
            <button v-else class="btn sm primary" :disabled="!data.integrations.strava.configured" @click="connect('strava')">Connect</button>
          </div>
          <div class="integ">
            <span class="i-logo"><Wand2 :size="20" /></span>
            <div class="spacer"><div class="bold">AI assistant</div><div class="tiny faint">{{ data.integrations.ai.configured ? 'Claude plans your day and writes weekly summaries' : 'Built-in planner active. Set ANTHROPIC_API_KEY on the server for Claude-powered planning and summaries.' }}</div></div>
            <span class="chip" :class="data.integrations.ai.configured ? 'mint' : ''">{{ data.integrations.ai.configured ? 'On' : 'Built-in' }}</span>
          </div>
        </div>
      </section>

      <section class="card" style="--i: 5">
        <div class="card-title"><span class="icon-bubble"><Database :size="17" /></span> Data</div>
        <p class="small muted">Want to see the app in full swing? Load six weeks of realistic sample data.</p>
        <div class="row wrap" style="gap: 8px; margin-top: 12px">
          <button class="btn soft" :disabled="busy === 'seed'" @click="seed">🎁 Load sample data</button>
          <button class="btn danger" :disabled="busy === 'wipe'" @click="wipe"><Trash2 :size="15" /> Clear my data</button>
        </div>
      </section>

      <section class="card" style="--i: 6">
        <div class="card-title"><span class="icon-bubble"><KeyRound :size="17" /></span> Account</div>
        <div class="row wrap" style="gap: 8px">
          <input class="input" type="password" v-model="password" placeholder="New password (8+ characters)" style="max-width: 320px" />
          <button class="btn" :disabled="password.length < 8" @click="changePassword">Change password</button>
          <span class="spacer"></span>
          <button class="btn danger" @click="logout"><LogOut :size="16" /> Sign out</button>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.settings { max-width: 820px; }
.profile-row { gap: 18px; align-items: flex-start; }
.swatch { width: 28px; height: 28px; border-radius: 50%; border: 3px solid var(--surface); box-shadow: 0 0 0 1px var(--border); cursor: pointer; transition: transform 0.3s var(--ease-spring); }
.swatch.active { transform: scale(1.2); box-shadow: 0 0 0 2px var(--text); }
.save-bar { position: sticky; bottom: 20px; z-index: 10; display: flex; align-items: center; gap: 8px; padding: 10px 12px 10px 18px; border-radius: 18px; border: 1px solid var(--border); box-shadow: var(--shadow-lg); }
.theme-pick { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.theme-opt { display: flex; align-items: center; justify-content: center; gap: 8px; height: 76px; border-radius: 16px; border: 2px solid var(--border); cursor: pointer; font-weight: 700; transition: all 0.35s var(--ease-spring); }
.theme-opt.light { background: #ffffff; color: #1c1b19; }
.theme-opt.dark { background: #1b1b19; color: #ecebe7; }
.theme-opt.active { border-color: var(--text); }
.steps-guide { margin: 12px 0; padding-left: 20px; display: flex; flex-direction: column; gap: 8px; font-size: 14px; color: var(--text-2); }
code { font-size: 12.5px; background: var(--surface-2); padding: 1px 6px; border-radius: 6px; word-break: break-all; }
.token-box { margin-top: 14px; padding: 14px; border-radius: 14px; background: color-mix(in srgb, var(--mint) 9%, var(--surface)); border: 1px solid color-mix(in srgb, var(--mint) 35%, transparent); overflow: hidden; }
.code-row { gap: 8px; margin-top: 6px; align-items: flex-start; }
.token { flex: 1; padding: 8px 10px; font-size: 13px; }
.curl { flex: 1; margin: 0; padding: 10px; background: var(--surface-2); border-radius: 10px; font-size: 12px; overflow-x: auto; white-space: pre; }
.token-list { position: relative; gap: 6px; margin-top: 12px; }
.token-row { gap: 10px; padding: 8px 10px; border-radius: 12px; background: var(--surface-2); }
.integ-list { gap: 4px; }
.integ { display: flex; align-items: center; gap: 12px; padding: 12px 4px; border-bottom: 1px solid var(--border); flex-wrap: wrap; }
.integ:last-child { border-bottom: none; }
.i-logo { width: 42px; height: 42px; display: grid; place-items: center; border-radius: 13px; background: var(--surface-2); font-size: 20px; color: var(--primary); flex: none; }
.spin { animation: spin 0.8s linear infinite; }
.week-start { margin-top: 16px; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
</style>
