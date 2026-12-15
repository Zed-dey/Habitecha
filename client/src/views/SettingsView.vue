<script setup>
import { shortcutName, setShortcutName } from '../lib/stepSync.js';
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
const origin = location.origin;
const whenUsed = (tk) => `${relDay(localDate(new Date(tk.last_used_at))).toLowerCase()} at ${new Date(tk.last_used_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
// The newest day in the last sync (a 7-day Shortcut sends one day per request).
const lastDay = (tk) => (tk.last_result?.days || []).slice().sort((a, b) => a.date.localeCompare(b.date)).pop();
const shortDate = (d) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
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
  if (route.query.connected) app.toast('Google Calendar connected', 'success', { icon: '🔌' });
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
        <p class="small muted">Web apps can't read Apple Health, so a small Shortcut on your iPhone reads today's steps and sends them here. You build it once (about 5 minutes), then an automation runs it a few times a day.</p>

        <div class="sg-step">
          <div class="sg-num">1</div>
          <div class="sg-body">
            <div class="bold">Check your phone can reach Habitecha</div>
            <p class="small muted">On your iPhone, open Safari and go to <code>{{ origin }}</code>. If the app loads, the Shortcut can reach it too. If it doesn't, the phone needs to be on the same network as the server (or your VPN, e.g. Tailscale), or the server needs a public address.</p>
          </div>
        </div>

        <div class="sg-step">
          <div class="sg-num">2</div>
          <div class="sg-body">
            <div class="bold">Create a token</div>
            <p class="small muted">The token lets the Shortcut send steps to your account without your password. It's shown once, so copy it somewhere you can paste on your phone (e.g. Notes) or do the next steps with this page open on the phone.</p>
            <Transition name="collapse">
              <div v-if="newToken"><div class="token-box">
                <div class="small bold">Your new token. Copy it now: it won't be shown again.</div>
                <div class="row code-row"><code class="token">{{ newToken.token }}</code><button class="btn sm" @click="copy(newToken.token, 'tok')"><Check v-if="copied === 'tok'" :size="14" /><Copy v-else :size="14" /></button></div>
              </div></div>
            </Transition>
            <div class="row wrap" style="gap: 8px; margin-top: 10px">
              <button class="btn primary" @click="createToken"><KeyRound :size="16" /> Create token</button>
            </div>
            <TransitionGroup name="list" tag="div" class="col token-list">
              <div v-for="tk in data.tokens" :key="tk.id" class="token-item">
              <div class="row token-row">
                <KeyRound :size="15" class="faint" />
                <div class="spacer">
                  <div class="small bold">{{ tk.name }} <code class="tiny">{{ tk.prefix }}…</code></div>
                  <div v-if="!tk.last_used_at" class="tiny faint">Not used yet</div>
                  <div v-else-if="tk.last_result && !tk.last_result.ok" class="tiny lost">Last try {{ whenUsed(tk) }}: nothing saved</div>
                  <div v-else class="tiny synced">Last synced {{ whenUsed(tk) }}<template v-if="lastDay(tk)"> · iPhone sent {{ (lastDay(tk).phone_steps ?? lastDay(tk).steps).toLocaleString() }} steps for {{ shortDate(lastDay(tk).date) }}</template></div>
                  <div v-if="lastDay(tk)?.kept" class="tiny faint">Kept the {{ lastDay(tk).steps.toLocaleString() }} you typed in for that day (it's higher). Change it on the Health page.</div>
                </div>
                <button class="btn sm ghost danger" @click="revoke(tk)">Revoke</button>
              </div>
              <div v-if="tk.last_result && !tk.last_result.ok" class="sync-error">
                <div class="small"><b>Why:</b> {{ tk.last_result.error }}</div>
                <div class="tiny faint" style="margin-top: 6px">What your iPhone sent:</div>
                <pre class="received">{{ JSON.stringify(tk.last_result.received, null, 2) }}</pre>
                <button class="btn sm" @click="data.load('tokens')"><RefreshCw :size="14" /> Check again</button>
              </div>
              </div>
            </TransitionGroup>
          </div>
        </div>

        <div class="sg-step">
          <div class="sg-num">3</div>
          <div class="sg-body">
            <div class="bold">Build the Shortcut</div>
            <p class="small muted">Open the <b>Shortcuts</b> app → <b>+</b> (top right) → name it <b>Habitecha steps</b>. Tap <b>Add Action</b>, search for each action below by name and add them in this order. Grey boxes show what to tap and fill in.</p>

            <div class="sc-action" style="--a: #e5484d">
              <div class="sc-head"><span class="sc-icon">♥</span> Find Health Samples</div>
              <div class="sc-line">Find <b>All Health Samples</b> where</div>
              <div class="sc-line"><span class="sc-pill">Type</span> is <span class="sc-pill">Steps</span></div>
              <div class="sc-line">tap <b>Add Filter</b> → <span class="sc-pill">Start Date</span> is <span class="sc-pill">Today</span></div>
              <div class="sc-line">Group By <span class="sc-pill">Day</span></div>
              <div class="sc-note">Grouping by day gives one total for today, counted the way the Health app counts it (iPhone and Apple Watch aren't added twice).</div>
            </div>

            <div class="sc-action" style="--a: #8e8e93">
              <div class="sc-head"><span class="sc-icon">∑</span> Calculate Statistics</div>
              <div class="sc-line">Calculate <span class="sc-pill">Sum</span> of <span class="sc-var">Health Samples</span></div>
            </div>

            <div class="sc-action" style="--a: #f5a524">
              <div class="sc-head"><span class="sc-icon">🗓</span> Format Date</div>
              <div class="sc-line">Format <span class="sc-var">Current Date</span></div>
              <div class="sc-line">tap the arrow ▸ → Date Format <span class="sc-pill">Custom</span>, Time Format <span class="sc-pill">None</span></div>
              <div class="sc-line">Format String <span class="sc-pill mono">yyyy-MM-dd</span> <button class="btn xs" @click="copy('yyyy-MM-dd', 'fmt')"><Check v-if="copied === 'fmt'" :size="12" /><Copy v-else :size="12" /></button></div>
            </div>

            <div class="sc-action" style="--a: #3b86d6">
              <div class="sc-head"><span class="sc-icon">⇄</span> Get Contents of URL</div>
              <div class="sc-line">Get contents of <span class="sc-pill mono wrap">{{ endpoint }}</span> <button class="btn xs" @click="copy(endpoint, 'url')"><Check v-if="copied === 'url'" :size="12" /><Copy v-else :size="12" /></button></div>
              <div class="sc-line">tap the arrow ▸ to show more:</div>
              <div class="sc-line">Method <span class="sc-pill">POST</span></div>
              <div class="sc-line">Headers → <b>Add new header</b>:</div>
              <div class="sc-kv"><span class="sc-pill mono">Authorization</span><span class="sc-pill mono wrap">Bearer {{ newToken?.token || 'hab_…your token…' }}</span><button v-if="newToken" class="btn xs" @click="copy(`Bearer ${newToken.token}`, 'hdr')"><Check v-if="copied === 'hdr'" :size="12" /><Copy v-else :size="12" /></button></div>
              <div class="sc-line">Request Body <span class="sc-pill">JSON</span> → <b>Add new field</b> twice:</div>
              <div class="sc-kv"><span class="sc-type">Text</span><span class="sc-pill mono">date</span><span class="sc-var">Formatted Date</span></div>
              <div class="sc-kv"><span class="sc-type">Number</span><span class="sc-pill mono">steps</span><span class="sc-var">Statistics Result</span></div>
              <div class="sc-note">Blue values are "magic variables": tap the value field, then pick the output of the earlier action from the bar above the keyboard. Write <b>Bearer</b>, a space, then paste the token.</div>
            </div>
          </div>
        </div>

        <div class="sg-step">
          <div class="sg-num">4</div>
          <div class="sg-body">
            <div class="bold">Test it</div>
            <p class="small muted">Tap <b>▶</b> at the bottom of the Shortcut. The first time, iPhone asks to allow access to Health (allow Steps) and to connect to your server (Allow). It should finish with <code>"ok": true, "saved": 1</code> and today's steps, your steps appear on the Health page, and the token above shows <span class="synced">Last synced today</span>.</p>
          </div>
        </div>

        <div class="sg-step">
          <div class="sg-num">5</div>
          <div class="sg-body">
            <div class="bold">Run it automatically</div>
            <p class="small muted"><b>Best:</b> run it whenever you open an app you use a lot. In Shortcuts, open the <b>Automation</b> tab → <b>+</b> → <b>App</b> → choose e.g. WhatsApp or Instagram, tick <b>Is Opened</b>, choose <b>Run Immediately</b> and turn off <b>Notify When Run</b> → <b>Next</b> → pick <b>Habitecha steps</b>. Your phone is unlocked whenever you open an app, so the sync always gets through.</p>
            <p class="small muted">Also handy: a few <b>Time of Day</b> automations (e.g. 1pm and 10pm, Daily, Run Immediately). Each run replaces today's number with the latest total, and a higher number you typed in yourself is kept.</p>
            <p class="small muted">Habitecha itself can't start the Shortcut when it opens (iPhones don't allow that for Home Screen web apps), but on an iPhone there's a <b>Sync steps</b> button on Today and Health that runs it in one tap.</p>
            <div class="field" style="margin-top: 8px; max-width: 320px">
              <label>Shortcut name (for the Sync steps button)</label>
              <input class="input" :value="shortcutName" @change="(e) => setShortcutName(e.target.value)" placeholder="Habitecha steps" />
            </div>
          </div>
        </div>

        <details class="sg-help">
          <summary class="small bold">Something not working?</summary>
          <ul class="small muted">
            <li><b>"Could not connect to the server"</b>: the phone can't reach <code>{{ origin }}</code> (see step 1).</li>
            <li><b>"Token not recognised or revoked"</b> or <b>"Personal API token required"</b>: check the header is named exactly <code>Authorization</code> and the value is <code>Bearer </code> + the token with no extra spaces. If in doubt, create a new token.</li>
            <li><b><code>"ok":false</code></b>: the reply says why, and so does this page under your token, along with exactly what your iPhone sent.</li>
            <li><b>Steps look doubled</b>: make sure <b>Group By: Day</b> is set in Find Health Samples.</li>
            <li><b>Some runs fail or send 0 steps</b>: iPhone doesn't let Shortcuts read Health data while the phone is locked, so a run at that moment can't get your steps. That's why step 5 uses several times a day; the next run catches up.</li>
          </ul>
          <div class="small bold" style="margin-top: 8px">Test from a computer instead</div>
          <div class="row code-row"><pre class="curl">{{ curl }}</pre><button class="btn sm" @click="copy(curl, 'curl')"><Check v-if="copied === 'curl'" :size="14" /><Copy v-else :size="14" /></button></div>
        </details>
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
.sg-step { display: flex; gap: 14px; padding: 14px 0; border-top: 1px solid var(--border); }
.sg-step:first-of-type { border-top: none; }
.sg-num { flex-shrink: 0; width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; background: var(--primary); color: var(--on-primary); font-weight: 650; font-size: 14px; }
.sg-body { flex: 1; min-width: 0; }
.sg-body p { margin: 4px 0 0; }
.synced { color: var(--accent); font-weight: 600; }
.sc-action { margin-top: 10px; padding: 12px 14px; border-radius: 14px; background: var(--surface-2); border: 1px solid var(--border); display: flex; flex-direction: column; gap: 6px; font-size: 14px; }
.sc-head { display: flex; align-items: center; gap: 8px; font-weight: 650; }
.sc-icon { width: 24px; height: 24px; border-radius: 7px; display: grid; place-items: center; background: var(--a); color: #fff; font-size: 13px; }
.sc-line, .sc-kv { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; color: var(--text-2); }
.sc-kv { padding-left: 12px; }
.sc-pill { padding: 2px 8px; border-radius: 7px; background: var(--surface); border: 1px solid var(--border); color: var(--text); font-weight: 600; font-size: 13px; }
.sc-pill.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
.sc-pill.wrap { word-break: break-all; }
.sc-var { padding: 2px 8px; border-radius: 7px; background: color-mix(in srgb, var(--water) 16%, var(--surface)); color: var(--water); font-weight: 600; font-size: 13px; }
.sc-type { font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-3); font-weight: 700; min-width: 54px; }
.sc-note { font-size: 12px; color: var(--text-3); margin-top: 2px; }
.btn.xs { padding: 3px 6px; min-height: 0; border-radius: 7px; }
.lost { color: var(--red); font-weight: 600; }
.sync-error { margin: 2px 0 6px; padding: 10px 12px; border-radius: 12px; background: color-mix(in srgb, var(--red) 7%, var(--surface)); border: 1px solid color-mix(in srgb, var(--red) 25%, transparent); }
.received { margin: 4px 0 8px; padding: 8px 10px; border-radius: 8px; background: var(--surface); font-size: 12px; overflow-x: auto; max-height: 160px; }
.sg-help { margin-top: 6px; padding: 12px 14px; border-radius: 12px; background: var(--surface-2); }
.sg-help summary { cursor: pointer; }
.sg-help ul { margin: 8px 0 0; padding-left: 18px; display: flex; flex-direction: column; gap: 6px; }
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
