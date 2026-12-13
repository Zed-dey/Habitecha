import { createRouter, createWebHistory } from 'vue-router';
import { useApp } from './stores/app.js';

const routes = [
  { path: '/login', component: () => import('./views/AuthView.vue'), meta: { public: true, bare: true } },
  { path: '/register', component: () => import('./views/AuthView.vue'), meta: { public: true, bare: true } },
  { path: '/', component: () => import('./views/TodayView.vue'), meta: { title: 'Today' } },
  { path: '/plan', component: () => import('./views/PlanView.vue'), meta: { title: 'Plan your day' } },
  { path: '/tasks', component: () => import('./views/TasksView.vue'), meta: { title: 'Tasks' } },
  { path: '/calendar', component: () => import('./views/CalendarView.vue'), meta: { title: 'Calendar' } },
  { path: '/focus', component: () => import('./views/FocusView.vue'), meta: { title: 'Focus' } },
  { path: '/habits', component: () => import('./views/HabitsView.vue'), meta: { title: 'Habits' } },
  { path: '/health', component: () => import('./views/HealthView.vue'), meta: { title: 'Health' } },
  { path: '/goals', component: () => import('./views/GoalsView.vue'), meta: { title: 'Goals' } },
  { path: '/review', component: () => import('./views/ReviewView.vue'), meta: { title: 'Review' } },
  { path: '/journal', component: () => import('./views/JournalView.vue'), meta: { title: 'Journal' } },
  { path: '/insights', component: () => import('./views/InsightsView.vue'), meta: { title: 'Insights' } },
  { path: '/groups', component: () => import('./views/GroupsView.vue'), meta: { title: 'Groups' } },
  { path: '/groups/:id', component: () => import('./views/GroupDetailView.vue'), meta: { title: 'Group' } },
  { path: '/join/:code', component: () => import('./views/JoinView.vue'), meta: { title: 'Join group' } },
  { path: '/achievements', component: () => import('./views/AchievementsView.vue'), meta: { title: 'Achievements' } },
  { path: '/settings', component: () => import('./views/SettingsView.vue'), meta: { title: 'Settings' } },
  { path: '/:pathMatch(.*)*', redirect: '/' },
];

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: (to, from, saved) => saved || { top: 0 },
});

router.beforeEach((to) => {
  const app = useApp();
  if (!to.meta.public && !app.authed) return { path: '/login', query: to.fullPath !== '/' ? { next: to.fullPath } : {} };
  if (to.meta.public && app.authed) return '/';
});

router.afterEach((to) => {
  document.title = to.meta.title ? `${to.meta.title} · Habitecha` : 'Habitecha';
});
