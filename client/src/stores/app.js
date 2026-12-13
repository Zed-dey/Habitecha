import { defineStore } from 'pinia';
import { api, setToken, getToken } from '../lib/api.js';

let toastId = 0;

export const useApp = defineStore('app', {
  state: () => ({
    user: null,
    stats: null,
    theme: document.documentElement.dataset.theme || 'light',
    toasts: [],
    quickAddOpen: false,
    levelUp: null,
    online: navigator.onLine,
  }),
  getters: {
    authed: (s) => Boolean(s.user),
    firstName: (s) => (s.user?.name || '').split(' ')[0],
  },
  actions: {
    async boot() {
      if (!getToken()) return;
      try {
        this.user = await api.get('/me');
      } catch (e) {
        if (e.status === 401) this.logout();
      }
    },
    async login(email, password) {
      const { token, user } = await api.post('/auth/login', { email, password });
      setToken(token);
      this.user = user;
    },
    async register(name, email, password) {
      const { token, user } = await api.post('/auth/register', { name, email, password });
      setToken(token);
      this.user = user;
    },
    logout() {
      setToken(null);
      this.user = null;
      this.stats = null;
    },
    async updateMe(patch) {
      this.user = await api.patch('/me', patch);
    },
    async loadStats() {
      const prev = this.stats;
      const next = await api.get('/stats');
      if (prev && next.level > prev.level) this.levelUp = next.level;
      this.stats = next;
    },
    toggleTheme() {
      this.theme = this.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = this.theme;
      localStorage.setItem('theme', this.theme);
    },
    toast(message, type = 'info', opts = {}) {
      const id = ++toastId;
      this.toasts.push({ id, message, type, action: opts.action, icon: opts.icon });
      setTimeout(() => this.dismiss(id), opts.duration || 3800);
      return id;
    },
    dismiss(id) {
      this.toasts = this.toasts.filter((t) => t.id !== id);
    },
    error(e) {
      this.toast(e?.message || String(e), 'error');
    },
  },
});
