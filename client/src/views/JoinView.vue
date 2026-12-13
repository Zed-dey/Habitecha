<script setup>
import { ref, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Users } from 'lucide-vue-next';
import { useApp } from '../stores/app.js';
import { useData } from '../stores/data.js';
import { api } from '../lib/api.js';
import { confetti } from '../lib/confetti.js';

const route = useRoute();
const router = useRouter();
const app = useApp();
const data = useData();
const group = ref(null);
const error = ref('');
onMounted(async () => {
  try {
    group.value = await api.get(`/groups/preview/${route.params.code}`);
    if (group.value.is_member) router.replace(`/groups/${group.value.id}`);
  } catch (e) { error.value = e.message; }
});
async function join() {
  try {
    const g = await api.post('/groups/join', { code: route.params.code });
    await data.load('groups');
    confetti({ count: 120 });
    router.replace(`/groups/${g.id}`);
  } catch (e) { app.error(e); }
}
</script>
<template>
  <div class="page join">
    <div class="card join-card">
      <template v-if="group">
        <div class="j-emoji">{{ group.emoji }}</div>
        <p class="muted">You're invited to join</p>
        <h1>{{ group.name }}</h1>
        <p class="small muted"><Users :size="14" style="vertical-align: -2px" /> {{ group.member_count }} member{{ group.member_count > 1 ? 's' : '' }}</p>
        <p class="small faint">Nothing of yours is shared until you choose to.</p>
        <button class="btn primary lg" @click="join">Join group</button>
      </template>
      <template v-else-if="error"><div class="j-emoji">🔗</div><h2>{{ error }}</h2><router-link to="/groups" class="btn">Back to groups</router-link></template>
      <div v-else class="skeleton" style="height: 220px; width: 100%"></div>
    </div>
  </div>
</template>
<style scoped>
.join { display: grid; place-items: center; min-height: 80vh; }
.join-card { width: min(420px, 100%); display: flex; flex-direction: column; align-items: center; gap: 10px; text-align: center; padding: 36px; animation: modal-in 0.6s var(--ease-spring); }
.j-emoji { font-size: 60px; animation: float 3s ease-in-out infinite; }
.join-card .btn { margin-top: 10px; }
</style>
