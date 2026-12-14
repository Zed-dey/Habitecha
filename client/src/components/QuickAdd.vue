<script setup>
import { ref, computed, watch, nextTick } from 'vue';
import * as chrono from 'chrono-node';
import { CheckSquare, CalendarPlus, BookOpen, CornerDownLeft, Clock, CalendarDays, Flame, Hourglass, Repeat } from 'lucide-vue-next';
import { useApp } from '../stores/app.js';
import { useData } from '../stores/data.js';
import { parseTask } from '../lib/nlp.js';
import { relDay, fmtTime, today, fmtDuration } from '../lib/date.js';
import { parseRepeat, describeRepeat, firstOccurrence, localZone } from '../lib/repeat.js';

const app = useApp();
const data = useData();
const text = ref('');
const mode = ref('task');
const input = ref(null);
const busy = ref(false);

const modes = [
  { value: 'task', label: 'Task', icon: CheckSquare, hint: 'gym tomorrow 7am for 1h !!' },
  { value: 'event', label: 'Event', icon: CalendarPlus, hint: 'lunch with Sam friday 1pm for 45m · work 8am-4pm every sun-thu' },
  { value: 'journal', label: 'Journal', icon: BookOpen, hint: 'What went well today?' },
];

watch(() => app.quickAddOpen, async (o) => {
  if (o) {
    text.value = '';
    await nextTick();
    input.value?.focus();
  }
});

// "every sun-thu", "daily", "weekdays"... make it a repeating event, even from Task mode
// (tasks don't repeat, events do).
const repeatHit = computed(() => (mode.value === 'journal' ? null : parseRepeat(text.value)));
const asEvent = computed(() => mode.value === 'event' || Boolean(repeatHit.value));
const parsed = computed(() => (mode.value === 'task' && !repeatHit.value ? parseTask(text.value) : null));
const parsedEvent = computed(() => {
  if (!asEvent.value || !text.value.trim()) return null;
  const repeat = repeatHit.value?.repeat || null;
  let rest = repeatHit.value ? repeatHit.value.text : text.value;
  let dur = 60;
  const m = rest.match(/\s(?:for\s+)?(\d+(?:\.\d+)?)\s*(h|hr|hrs|hours?|m|min|mins|minutes?)\b/i);
  if (m) {
    dur = Math.round(/^h/i.test(m[2]) ? parseFloat(m[1]) * 60 : parseFloat(m[1]));
    rest = rest.replace(m[0], ' ');
  }
  // A repeating event starts on its first matching day from today, even if today's slot has passed.
  const r = chrono.parse(rest, new Date(), { forwardDate: !repeat })[0];
  let start = r ? r.start.date() : null;
  let end = r?.end ? r.end.date() : null;
  if (r) rest = rest.slice(0, r.index) + rest.slice(r.index + r.text.length);
  if (start && !r.start.isCertain('hour')) start.setHours(9, 0, 0, 0);
  if (!start && repeat) {
    start = new Date();
    start.setHours(9, 0, 0, 0);
  }
  if (start && !end) end = new Date(start.getTime() + dur * 60000);
  if (start && end && end <= start) end = new Date(end.getTime() + 86400000);
  if (start && repeat) {
    const first = firstOccurrence(start, repeat);
    end = new Date(end.getTime() + (first - start));
    start = first;
  }
  const title = rest.replace(/\s+/g, ' ').replace(/\s+(at|on|from)\s*$/i, '').trim();
  return { title: title ? title[0].toUpperCase() + title.slice(1) : '', start, end, repeat };
});

const canSubmit = computed(() => {
  if (asEvent.value) return Boolean(parsedEvent.value?.title && parsedEvent.value.start);
  if (mode.value === 'task') return Boolean(parsed.value?.title);
  if (mode.value === 'event') return Boolean(parsedEvent.value?.title && parsedEvent.value.start);
  return Boolean(text.value.trim());
});

async function submit() {
  if (!canSubmit.value || busy.value) return;
  busy.value = true;
  try {
    if (asEvent.value) {
      const e = parsedEvent.value;
      await data.create('events', { title: e.title, start_at: e.start.toISOString(), end_at: e.end.toISOString(), kind: 'event', ...(e.repeat ? { repeat: e.repeat, tz: localZone() } : {}) });
      app.toast(e.repeat ? `Added “${e.title}”: ${describeRepeat(e.repeat, localDay(e.start))}, ${fmtTime(e.start)} – ${fmtTime(e.end)}` : `Event added for ${relDay(localDay(e.start))} at ${fmtTime(e.start)}`, 'success', e.repeat ? { icon: '🔁' } : undefined);
    } else if (mode.value === 'task') {
      await data.create('tasks', parsed.value);
      const p = parsed.value;
      app.toast(p.due_time ? `Added “${p.title}” to your calendar, ${relDay(p.due_date)} at ${p.due_time}` : `Added “${p.title}”`, 'success');
    } else if (mode.value === 'event') {
      const e = parsedEvent.value;
      await data.create('events', { title: e.title, start_at: e.start.toISOString(), end_at: e.end.toISOString(), kind: 'event' });
      app.toast(`Event added for ${relDay(localDay(e.start))} at ${fmtTime(e.start)}`, 'success');
    } else {
      await data.create('journal', { day: today(), body: text.value.trim() });
      app.toast('Journal entry saved', 'success', { icon: '📓' });
    }
    text.value = '';
    app.quickAddOpen = false;
  } catch (e) {
    app.error(e);
  } finally {
    busy.value = false;
  }
}
const localDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function onKey(e) {
  if (e.key === 'Escape') app.quickAddOpen = false;
  if (e.key === 'Tab') {
    e.preventDefault();
    const i = modes.findIndex((m) => m.value === mode.value);
    mode.value = modes[(i + (e.shiftKey ? 2 : 1)) % 3].value;
  }
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    submit();
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="qa">
      <div v-if="app.quickAddOpen" class="qa-wrap" @mousedown.self="app.quickAddOpen = false">
        <div class="qa glass">
          <div class="qa-modes">
            <button v-for="m in modes" :key="m.value" :class="{ active: mode === m.value }" @click="mode = m.value; input?.focus()">
              <component :is="m.icon" :size="15" /> {{ m.label }}
            </button>
            <span class="spacer"></span>
            <span class="tiny faint hide-sm">Tab to switch</span>
          </div>
          <div class="qa-input-row">
            <textarea v-if="mode === 'journal'" ref="input" v-model="text" class="qa-input" rows="3" :placeholder="modes[2].hint" @keydown="onKey"></textarea>
            <input v-else ref="input" v-model="text" class="qa-input" :placeholder="modes.find((m) => m.value === mode).hint" @keydown="onKey" />
            <button class="btn primary icon" :disabled="!canSubmit || busy" @click="submit"><CornerDownLeft :size="18" /></button>
          </div>
          <TransitionGroup name="chip" tag="div" class="qa-chips">
            <template v-if="mode === 'task' && parsed && !asEvent">
              <span v-if="parsed.title" key="t" class="chip violet">“{{ parsed.title }}”</span>
              <span v-if="parsed.due_date" key="d" class="chip cyan"><CalendarDays :size="12" /> {{ relDay(parsed.due_date) }}</span>
              <span v-if="parsed.due_time" key="tm" class="chip cyan"><Clock :size="12" /> {{ parsed.due_time }}</span>
              <span v-if="parsed.estimate_min" key="e" class="chip amber"><Hourglass :size="12" /> {{ fmtDuration(parsed.estimate_min) }}</span>
              <span v-if="parsed.priority" key="p" class="chip pink"><Flame :size="12" /> Priority {{ parsed.priority }}</span>
              <span v-if="parsed.subtasks?.length" key="s" class="chip">{{ parsed.subtasks.length }} item{{ parsed.subtasks.length > 1 ? 's' : '' }}: {{ parsed.subtasks.map((x) => x.title).join(', ') }}</span>
            </template>
            <template v-if="asEvent && parsedEvent">
              <span v-if="parsedEvent.title" key="et" class="chip violet">“{{ parsedEvent.title }}”</span>
              <span v-if="parsedEvent.repeat" key="er" class="chip amber"><Repeat :size="12" /> {{ describeRepeat(parsedEvent.repeat, parsedEvent.start ? localDay(parsedEvent.start) : today()) }}<template v-if="mode === 'task'"> · added as an event</template></span>
              <span v-if="parsedEvent.start" key="es" class="chip cyan"><CalendarDays :size="12" /> {{ relDay(localDay(parsedEvent.start)) }} · {{ fmtTime(parsedEvent.start) }}–{{ fmtTime(parsedEvent.end) }}</span>
              <span v-else key="en" class="chip">Add a day or time, e.g. “tomorrow 3pm”</span>
            </template>
          </TransitionGroup>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.qa-wrap { position: fixed; inset: 0; z-index: 150; background: rgba(14, 10, 30, 0.3); backdrop-filter: blur(5px); display: flex; justify-content: center; align-items: flex-start; padding: 14vh 16px 0; }
.qa { width: min(620px, 100%); border-radius: 24px; border: 1px solid var(--border); box-shadow: var(--shadow-lg); padding: 12px; }
.qa-modes { display: flex; gap: 4px; align-items: center; margin-bottom: 8px; padding: 0 2px; }
.qa-modes button { display: flex; align-items: center; gap: 6px; border: none; background: none; padding: 6px 11px; border-radius: 10px; font-weight: 650; font-size: 13px; color: var(--text-2); cursor: pointer; transition: all 0.25s var(--ease-out); }
.qa-modes button.active { background: var(--primary-soft); color: var(--primary); }
.qa-input-row { display: flex; gap: 8px; align-items: flex-start; }
.qa-input { flex: 1; border: none; outline: none; background: var(--surface); border-radius: 14px; padding: 14px 16px; font-size: 17px; font-weight: 550; resize: none; box-shadow: inset 0 0 0 1.5px var(--border); transition: box-shadow 0.25s; }
.qa-input:focus { box-shadow: inset 0 0 0 2px var(--primary), 0 0 0 5px var(--primary-soft); }
.qa-input-row .btn { height: 52px; width: 52px; border-radius: 14px; }
.qa-chips { display: flex; flex-wrap: wrap; gap: 6px; min-height: 28px; padding: 10px 4px 2px; }
.chip-enter-active { transition: all 0.4s var(--ease-spring); }
.chip-leave-active { transition: all 0.15s; position: absolute; }
.chip-enter-from { opacity: 0; transform: scale(0.6) translateY(6px); }
.chip-leave-to { opacity: 0; transform: scale(0.8); }
.chip-move { transition: transform 0.35s var(--ease-out); }
.qa-enter-active { transition: opacity 0.25s; }
.qa-enter-active .qa { animation: qa-in 0.45s var(--ease-spring); }
.qa-leave-active { transition: opacity 0.18s; }
.qa-enter-from, .qa-leave-to { opacity: 0; }
@keyframes qa-in { from { transform: translateY(-24px) scale(0.96); opacity: 0; } to { transform: none; opacity: 1; } }
@media (max-width: 860px) { .hide-sm { display: none; } .qa-wrap { padding-top: 8vh; } }
</style>
