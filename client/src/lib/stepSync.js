import { ref } from 'vue';

// The "Habitecha steps" Shortcut from Settings → iPhone step sync can be started
// from the app: iOS lets a web page ask the Shortcuts app to run a shortcut by name.
const KEY = 'habitecha.shortcutName';
export const DEFAULT_SHORTCUT = 'Habitecha steps';
export const shortcutName = ref(localStorage.getItem(KEY) || DEFAULT_SHORTCUT);
export function setShortcutName(name) {
  shortcutName.value = name.trim() || DEFAULT_SHORTCUT;
  localStorage.setItem(KEY, shortcutName.value);
}

/** iPhone or iPad (iPads report themselves as a Mac with a touch screen). */
export const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/**
 * Runs the Shortcut, then reloads steps when the user comes back to the app.
 * `reload` is called a few times because the Shortcut may still be sending.
 */
export function runStepShortcut(reload) {
  const back = () => {
    if (document.visibilityState !== 'visible') return;
    document.removeEventListener('visibilitychange', back);
    [800, 3000, 8000].forEach((ms) => setTimeout(reload, ms));
  };
  document.addEventListener('visibilitychange', back);
  location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(shortcutName.value)}`;
}
