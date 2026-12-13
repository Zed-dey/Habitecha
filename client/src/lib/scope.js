import { reactive } from 'vue';

/**
 * Asks which occurrences of a repeating event a change applies to.
 * const scope = await askScope('edit'); // 'one' | 'following' | 'all' | null
 */
export const scopePrompt = reactive({ open: false, action: 'edit', allowOne: true, resolve: null });

export function askScope(action = 'edit', { allowOne = true } = {}) {
  return new Promise((resolve) => {
    Object.assign(scopePrompt, { open: true, action, allowOne, resolve });
  });
}
export function answerScope(value) {
  const r = scopePrompt.resolve;
  Object.assign(scopePrompt, { open: false, resolve: null });
  r?.(value);
}
