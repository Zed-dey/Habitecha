import { defineStore } from 'pinia';
import { api } from '../lib/api.js';
import { today, addDays } from '../lib/date.js';
import { useApp } from './app.js';

const byId = (list) => Object.fromEntries(list.map((x) => [x.id, x]));

export const useData = defineStore('data', {
  state: () => ({
    loaded: {},
    tasks: [],
    goals: [],
    habits: [],
    checks: [], // {habit_id, day}
    events: [],
    series: [], // repeating events (the series rows, with their pauses)
    eventRange: null, // {from, to} ISO
    workouts: [],
    steps: [],
    water: [],
    weights: [], // {day, kg}
    focus: [],
    journal: [],
    reviews: [],
    groups: [],
    invites: [],
    tokens: [],
    integrations: null,
    plannedToday: null,
  }),

  getters: {
    goalMap: (s) => byId(s.goals),
    taskMap: (s) => byId(s.tasks),
    habitMap: (s) => byId(s.habits),
    openTasks: (s) => s.tasks.filter((t) => !t.done),
    checkSet: (s) => new Set(s.checks.map((c) => `${c.habit_id}|${c.day}`)),
    checksByHabit: (s) => {
      const m = {};
      for (const c of s.checks) (m[c.habit_id] ||= []).push(c.day);
      return m;
    },
    stepsByDay: (s) => Object.fromEntries(s.steps.map((r) => [r.day, r.steps])),
    waterByDay: (s) => {
      const m = {};
      for (const w of s.water) m[w.day] = (m[w.day] || 0) + w.ml;
      return m;
    },
    activeHabits: (s) => s.habits.filter((h) => !h.archived),
  },

  actions: {
    async init() {
      await Promise.all([
        this.load('tasks'), this.load('goals'), this.load('habits'), this.load('checks'),
        this.load('steps'), this.load('water'), this.load('groups'), this.load('invites'), this.load('plan'),
        this.loadEvents(addDays(today(), -42), addDays(today(), 60)),
      ]);
      useApp().loadStats().catch(() => {});
    },

    async load(what) {
      const t = today();
      const map = {
        tasks: () => api.get('/tasks'),
        goals: () => api.get('/goals'),
        habits: () => api.get('/habits'),
        checks: () => api.get(`/habit-checks?from=${addDays(t, -180)}`),
        workouts: () => api.get(`/workouts?from=${addDays(t, -120)}`),
        steps: () => api.get(`/steps?from=${addDays(t, -90)}`),
        water: () => api.get(`/water?from=${addDays(t, -60)}`),
        weights: () => api.get(`/weights?from=${addDays(t, -730)}`),
        focus: () => api.get(`/focus?from=${addDays(t, -60)}`),
        journal: () => api.get('/journal'),
        reviews: () => api.get('/reviews'),
        groups: () => api.get('/groups'),
        invites: () => api.get('/invites'),
        tokens: () => api.get('/tokens'),
        integrations: () => api.get('/integrations'),
        plan: async () => (await api.get(`/plan/${t}`)).planned,
      };
      const key = what === 'plan' ? 'plannedToday' : what;
      this[key] = await map[what]();
      this.loaded[what] = true;
    },

    async ensure(...what) {
      await Promise.all(what.filter((w) => !this.loaded[w]).map((w) => this.load(w)));
    },

    async loadEvents(from, to) {
      const f = new Date(from + (from.length === 10 ? 'T00:00:00' : '')).toISOString();
      const tt = new Date(to + (to.length === 10 ? 'T00:00:00' : '')).toISOString();
      const r = this.eventRange;
      const nf = r && r.from < f ? r.from : f;
      const nt = r && r.to > tt ? r.to : tt;
      const rows = await api.get(`/events?from=${encodeURIComponent(nf)}&to=${encodeURIComponent(nt)}`);
      this.events = rows;
      this.eventRange = { from: nf, to: nt };
      this.loaded.events = true;
    },

    /** Called for every live-update message */
    async refresh(entity) {
      const map = {
        tasks: ['tasks'], goals: ['goals'], habits: ['habits'], habit_checks: ['checks'], workouts: ['workouts', 'goals'],
        steps: ['steps'], water: ['water'], weights: ['weights', 'goals'], focus: ['focus'], journal: ['journal'], reviews: ['reviews'],
        groups: ['groups', 'invites'],
      };
      try {
        if (entity === '*') {
          const loadedKeys = Object.keys(this.loaded).filter((k) => k !== 'events' && k !== 'series');
          await Promise.all(loadedKeys.map((k) => this.load(k)));
          if (this.eventRange) await this.reloadEvents();
        } else if (entity === 'events') {
          await this.reloadEvents();
        } else {
          await Promise.all((map[entity] || []).filter((k) => this.loaded[k]).map((k) => this.load(k)));
        }
      } catch {
        /* offline: ignore */
      }
      useApp().loadStats().catch(() => {});
    },

    async reloadEvents() {
      if (this.loaded.series) this.loadSeries().catch(() => {});
      if (!this.eventRange) return;
      this.events = await api.get(`/events?from=${encodeURIComponent(this.eventRange.from)}&to=${encodeURIComponent(this.eventRange.to)}`);
    },

    // ---------- repeating events ----------
    async loadSeries() {
      this.series = await api.get('/events/series');
      this.loaded.series = true;
    },
    /** Edit an occurrence of a repeating event. scope: 'one' | 'following' | 'all' */
    async saveOccurrence(ev, scope, patch) {
      const row = await api.patch(`/events/${ev.series_id}/occurrences/${ev.occurrence}`, { scope, patch });
      await this.reloadEvents();
      return row;
    },
    async deleteOccurrence(ev, scope) {
      await api.del(`/events/${ev.series_id}/occurrences/${ev.occurrence}?scope=${scope}`);
      await this.reloadEvents();
    },
    async addPause(seriesId, body) {
      const row = await api.post(`/events/${seriesId}/pauses`, body);
      await this.reloadEvents();
      return row;
    },
    async removePause(seriesId, pauseId) {
      await api.del(`/events/${seriesId}/pauses/${pauseId}`);
      await this.reloadEvents();
    },

    // ---------- generic CRUD ----------
    async create(entity, body) {
      const row = await api.post(`/${entity}`, body);
      this[entity === 'water' ? 'water' : entity].push(row);
      this.afterChange(entity, body);
      return row;
    },
    async update(entity, id, patch) {
      const list = this[entity];
      const i = list.findIndex((x) => x.id === id);
      const before = i >= 0 ? { ...list[i] } : null;
      if (i >= 0) list[i] = { ...list[i], ...patch }; // optimistic
      try {
        const row = await api.patch(`/${entity}/${id}`, patch);
        const j = list.findIndex((x) => x.id === id);
        if (j >= 0) list[j] = row;
        this.afterChange(entity, patch);
        return row;
      } catch (e) {
        if (before) list[list.findIndex((x) => x.id === id)] = before;
        throw e;
      }
    },
    async remove(entity, id) {
      const list = this[entity];
      const i = list.findIndex((x) => x.id === id);
      const removed = i >= 0 ? list.splice(i, 1)[0] : null;
      try {
        await api.del(`/${entity}/${id}`);
        this.afterChange(entity);
      } catch (e) {
        if (removed) list.splice(i, 0, removed);
        throw e;
      }
      return removed;
    },
    afterChange(entity, body) {
      // Repeating events are expanded by the server, so fetch the occurrences again.
      if (entity === 'events' && body && 'repeat' in body) this.reloadEvents().catch(() => {});
      // The server blocks calendar time for tasks with a time (see syncTaskBlock).
      if (entity === 'tasks' && body && ['due_date', 'due_time', 'estimate_min', 'title'].some((k) => k in body)) this.reloadEvents().catch(() => {});
      if (['tasks', 'water', 'workouts', 'journal', 'reviews'].includes(entity)) useApp().loadStats().catch(() => {});
      // Measured goals read their current value from workouts and weights.
      if (['goals', 'workouts'].includes(entity)) this.reloadGoals();
    },
    reloadGoals() {
      if (this.loaded.goals) this.load('goals').catch(() => {});
    },

    // ---------- specific ----------
    async toggleTask(task) {
      return this.update('tasks', task.id, { done: !task.done });
    },
    async toggleHabit(habitId, day) {
      const key = `${habitId}|${day}`;
      const had = this.checkSet.has(key);
      if (had) this.checks = this.checks.filter((c) => !(c.habit_id === habitId && c.day === day));
      else this.checks.push({ habit_id: habitId, day });
      try {
        await api.post(`/habits/${habitId}/toggle`, { day });
        useApp().loadStats().catch(() => {});
      } catch (e) {
        await this.load('checks');
        throw e;
      }
      return !had;
    },
    async setSteps(day, steps) {
      const row = await api.put(`/steps/${day}`, { steps });
      const i = this.steps.findIndex((s) => s.day === day);
      if (i >= 0) this.steps[i] = row;
      else this.steps.push(row);
      useApp().loadStats().catch(() => {});
    },
    async usePhoneSteps(day) {
      const row = await api.post(`/steps/${day}/use-phone`, {});
      const i = this.steps.findIndex((s) => s.day === day);
      if (i >= 0) this.steps[i] = row;
      useApp().loadStats().catch(() => {});
    },
    async setWeight(day, kg) {
      const row = await api.put(`/weights/${day}`, { kg });
      const i = this.weights.findIndex((w) => w.day === day);
      if (i >= 0) this.weights[i] = row;
      else this.weights = [...this.weights, row].sort((a, b) => a.day.localeCompare(b.day));
      this.reloadGoals();
      return row;
    },
    async removeWeight(day) {
      const before = this.weights;
      this.weights = this.weights.filter((w) => w.day !== day);
      try { await api.del(`/weights/${day}`); } catch (e) { this.weights = before; throw e; }
      this.reloadGoals();
    },
    async removeFocus(id) {
      const before = this.focus;
      this.focus = this.focus.filter((f) => f.id !== id);
      try {
        await api.del(`/focus/${id}`);
        useApp().loadStats().catch(() => {});
        await this.reloadEvents(); // its calendar block is gone too
      } catch (e) { this.focus = before; throw e; }
    },
    async savePlan(top3) {
      await api.post(`/plan/${today()}`, { top3 });
      this.plannedToday = true;
      await this.load('tasks');
      useApp().loadStats().catch(() => {});
    },
  },
});
