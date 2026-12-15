import { ref } from 'vue';

// Shared screen facts for layouts that differ on phones.
const narrowQuery = window.matchMedia('(max-width: 860px)');
const touchQuery = window.matchMedia('(hover: none), (pointer: coarse)');
export const isMobile = ref(narrowQuery.matches);
export const isTouch = ref(touchQuery.matches);
narrowQuery.addEventListener?.('change', (e) => (isMobile.value = e.matches));
touchQuery.addEventListener?.('change', (e) => (isTouch.value = e.matches));

/** A short buzz on phones that support it (Android; iPhones ignore it). */
export const buzz = (ms = 12) => navigator.vibrate?.(ms);
