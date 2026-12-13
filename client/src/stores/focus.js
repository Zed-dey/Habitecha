import { defineStore } from 'pinia';
import { api } from '../lib/api.js';
import { useData } from './data.js';
import { useApp } from './app.js';

const KEY = 'focus-session';

/** The running focus timer survives navigation and reloads. */
export const useFocus = defineStore('focus', {
  state: () => ({
    session: JSON.parse(localStorage.getItem(KEY) || 'null'), // {id, task_id, planned_min, started, pausedAt, pausedTotal, mode}
    now: Date.now(),
    breakUntil: null,
  }),
  getters: {
    running: (s) => Boolean(s.session),
    paused: (s) => Boolean(s.session?.pausedAt),
    elapsedMs(s) {
      if (!s.session) return 0;
      const end = s.session.pausedAt || s.now;
      return Math.max(0, end - s.session.started - (s.session.pausedTotal || 0));
    },
    remainingMs() {
      if (!this.session) return 0;
      return Math.max(0, this.session.planned_min * 60000 - this.elapsedMs);
    },
    progress() {
      if (!this.session) return 0;
      return Math.min(1, this.elapsedMs / (this.session.planned_min * 60000));
    },
  },
  actions: {
    tick() {
      this.now = Date.now();
      if (this.session && !this.session.pausedAt && this.remainingMs <= 0 && !this.session.finishing) {
        this.finish(true);
      }
      if (this.breakUntil && this.now >= this.breakUntil) {
        this.breakUntil = null;
        useApp().toast('Break is over. Ready for another round?', 'info', { icon: '⏰' });
        notify('Break is over', 'Ready for another round?');
      }
    },
    persist() {
      if (this.session) localStorage.setItem(KEY, JSON.stringify(this.session));
      else localStorage.removeItem(KEY);
    },
    async start(task_id, planned_min) {
      const row = await api.post('/focus/start', { task_id, planned_min });
      this.session = { id: row.id, task_id, planned_min, started: Date.now(), pausedAt: null, pausedTotal: 0 };
      this.breakUntil = null;
      this.persist();
      if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    },
    pause() {
      if (!this.session || this.session.pausedAt) return;
      this.session.pausedAt = Date.now();
      this.persist();
    },
    resume() {
      if (!this.session?.pausedAt) return;
      this.session.pausedTotal += Date.now() - this.session.pausedAt;
      this.session.pausedAt = null;
      this.persist();
    },
    async distraction(note) {
      if (!this.session) return;
      await api.post(`/focus/${this.session.id}/distraction`, { note });
    },
    async finish(completed = false) {
      if (!this.session) return;
      this.session.finishing = true;
      const s = this.session;
      const actual = Math.round(this.elapsedMs / 60000);
      try {
        await api.post(`/focus/${s.id}/finish`, { actual_min: actual, completed });
      } finally {
        this.session = null;
        this.persist();
      }
      const app = useApp();
      if (completed) {
        const brk = app.user?.break_minutes || 5;
        this.breakUntil = Date.now() + brk * 60000;
        app.toast(`Session complete! Enjoy a ${brk}-minute break.`, 'success', { icon: '🎉' });
        notify('Focus session complete', `Take a ${brk}-minute break.`);
      }
      const data = useData();
      data.load('focus').catch(() => {});
      data.reloadEvents().catch(() => {});
      app.loadStats().catch(() => {});
      return { completed, actual };
    },
    async cancel() {
      if (!this.session) return;
      const s = this.session;
      this.session = null;
      this.persist();
      await api.post(`/focus/${s.id}/finish`, { actual_min: 0, completed: false }).catch(() => {});
    },
  },
});

function notify(title, body) {
  try {
    if ('Notification' in window && Notification.permission === 'granted' && document.hidden) new Notification(title, { body, icon: '/pwa-192.png' });
  } catch {}
}
