import { defineStore } from 'pinia';
import { ref, watch } from 'vue';

export const AI_HINTS_PREFERENCE_KEY = 'cel.ai-hints.enabled';

function storedPreference(): boolean {
  try { return localStorage.getItem(AI_HINTS_PREFERENCE_KEY) === '1'; }
  catch { return false; }
}

/** One preference across games; running requests and ranked results stay local to each board. */
export const useAiHintsStore = defineStore('aiHints', () => {
  const enabled = ref(storedPreference());
  watch(enabled, value => {
    try { localStorage.setItem(AI_HINTS_PREFERENCE_KEY, value ? '1' : '0'); }
    catch { /* Keep the current session usable when storage is unavailable. */ }
  }, { flush: 'sync' });
  return { enabled };
});
