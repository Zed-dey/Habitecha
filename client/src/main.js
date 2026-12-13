import { createApp } from 'vue';
import { createPinia } from 'pinia';
import './styles/main.css';
import App from './App.vue';
import { router } from './router.js';
import { useApp } from './stores/app.js';
import { setUnauthorizedHandler } from './lib/api.js';

const app = createApp(App);
app.use(createPinia());

const store = useApp();
setUnauthorizedHandler(() => {
  store.logout();
  router.push('/login');
});

await store.boot();
app.use(router);
app.mount('#app');
