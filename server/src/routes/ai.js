import { expandSeries, SERIES_IN_RANGE } from '../recurrence.js';
import Anthropic from '@anthropic-ai/sdk';
import { one, many } from '../db.js';
import { reviewFacts } from './core.js';
import { addDays, today, tzOffset } from '../util.js';

const MODEL = process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';
const aiEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
let client;
const claude = () => (client ||= new Anthropic());

/** One Claude call with structured JSON output. Returns null if the model declines or fails. */
async function askClaude(system, prompt, schema, log) {
  if (!aiEnabled()) return null;
  try {
    const res = await claude().beta.messages.create({
      model: MODEL,
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema } },
      system,
      messages: [{ role: 'user', content: prompt }],
    });
    if (res.stop_reason === 'refusal') return null;
    const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    return JSON.parse(text);
  } catch (e) {
    log?.warn({ err: e }, 'AI request failed, using built-in fallback');
    return null;
  }
}

const PLAN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['message', 'blocks'],
  properties: {
    message: { type: 'string' },
    blocks: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['task_id', 'start', 'end', 'reason'],
        properties: {
          task_id: { type: 'string' },
          start: { type: 'string', description: 'ISO 8601 timestamp with offset' },
          end: { type: 'string', description: 'ISO 8601 timestamp with offset' },
          reason: { type: 'string' },
        },
      },
    },
  },
};

/** Greedy planner: top 3 first, then overdue, then due today, slotted into free gaps. */
function heuristicPlan(tasks, events, windowStart, windowEnd) {
  const busy = events
    .map((e) => [new Date(e.start_at).getTime(), new Date(e.end_at).getTime()])
    .sort((a, b) => a[0] - b[0]);
  const gaps = [];
  let cursor = windowStart;
  for (const [s, e] of busy) {
    if (e <= cursor) continue;
    if (s > cursor) gaps.push([cursor, Math.min(s, windowEnd)]);
    cursor = Math.max(cursor, e);
    if (cursor >= windowEnd) break;
  }
  if (cursor < windowEnd) gaps.push([cursor, windowEnd]);

  const blocks = [];
  const round5 = (t) => Math.ceil(t / 300000) * 300000;
  for (const t of tasks) {
    const need = (t.estimate_min || 30) * 60000;
    for (const g of gaps) {
      const start = round5(g[0]);
      if (g[1] - start >= need) {
        blocks.push({ task_id: t.id, start: new Date(start).toISOString(), end: new Date(start + need).toISOString(), reason: t.why });
        g[0] = start + need + 5 * 60000; // 5 minute breather between blocks
        break;
      }
    }
  }
  const message = blocks.length
    ? `I found room for ${blocks.length} task${blocks.length > 1 ? 's' : ''} around your events, starting with your top priorities.`
    : 'Your day looks full. Consider moving a task to tomorrow.';
  return { message, blocks };
}

export default async function aiRoutes(app) {
  app.post('/api/ai/plan-day', { preHandler: app.auth }, async (req) => {
    const uid = req.user.id;
    const day = req.body?.day || today(req);
    const windowStart = Math.max(new Date(req.body?.window_start || Date.now()).getTime(), Date.now());
    const windowEnd = new Date(req.body?.window_end || Date.now() + 8 * 3600000).getTime();
    if (windowEnd <= windowStart) return { message: 'The working day is over. Rest up!', blocks: [], source: 'built-in' };

    const range = [uid, new Date(windowStart).toISOString(), new Date(windowEnd).toISOString()];
    const series = await many(`SELECT * FROM events e WHERE user_id = $1 AND ${SERIES_IN_RANGE('e', '$2', '$3')}`, range);
    const events = [
      ...(await many(`SELECT title, start_at, end_at, kind, task_id FROM events WHERE user_id = $1 AND repeat IS NULL AND start_at < $3 AND end_at > $2`, range)),
      ...(await expandSeries(series, range[1], range[2])),
    ].sort((a, b) => (a.start_at < b.start_at ? -1 : 1));
    const scheduled = new Set(events.map((e) => e.task_id).filter(Boolean));
    const open = await many(
      `SELECT id, title, estimate_min, due_date, top3_date, priority FROM tasks WHERE user_id = $1 AND NOT done
       ORDER BY (top3_date = $2) DESC NULLS LAST, (due_date < $2) DESC NULLS LAST, (due_date = $2) DESC NULLS LAST, priority DESC, created_at
       LIMIT 40`,
      [uid, day],
    );
    const candidates = open
      .filter((t) => !scheduled.has(t.id))
      .map((t) => ({
        ...t,
        why: t.top3_date === day ? 'One of your top 3 today' : t.due_date && t.due_date < day ? 'Overdue' : t.due_date === day ? 'Due today' : 'Next up',
      }));
    if (!candidates.length) return { message: 'Nothing left to schedule. Nice work!', blocks: [], source: 'built-in' };

    const ai = await askClaude(
      'You are the planning assistant in a productivity app. Schedule the user\'s tasks into free time between their existing events. ' +
        'Prioritise top-3 tasks, then overdue, then due today. Use each task\'s estimate (default 30 minutes), leave 5-10 minute breaks, ' +
        'never overlap events, and stay inside the window. Use only the given task ids. Keep the message to one or two friendly sentences.',
      JSON.stringify({
        window: { start: new Date(windowStart).toISOString(), end: new Date(windowEnd).toISOString(), utc_offset_minutes: -tzOffset(req) },
        events: events.map(({ title, start_at, end_at }) => ({ title, start_at, end_at })),
        tasks: candidates.slice(0, 20).map(({ id, title, estimate_min, why }) => ({ id, title, estimate_min, why })),
      }),
      PLAN_SCHEMA,
      req.log,
    );
    if (ai) {
      const ids = new Set(candidates.map((t) => t.id));
      ai.blocks = ai.blocks.filter((b) => ids.has(b.task_id) && !isNaN(Date.parse(b.start)) && Date.parse(b.end) > Date.parse(b.start));
      return { ...ai, source: 'claude' };
    }
    return { ...heuristicPlan(candidates, events, windowStart, windowEnd), source: 'built-in' };
  });

  app.post('/api/ai/weekly-summary', { preHandler: app.auth }, async (req) => {
    const to = req.body?.day || today(req);
    const from = addDays(to, -6);
    const f = await reviewFacts(req.user.id, from, to, tzOffset(req));
    const user = await one('SELECT name, step_goal, water_goal_ml FROM users WHERE id = $1', [req.user.id]);
    const habitPct = f.habits.possible ? Math.round((f.habits.checks / f.habits.possible) * 100) : null;

    const ai = await askClaude(
      'You write the weekly summary in a productivity app. Write 3 to 5 warm, specific sentences in second person from the facts given: ' +
        'what went well, what slipped, and one concrete suggestion for next week. Plain text, no lists, no emoji.',
      JSON.stringify({
        name: user.name,
        week: { from, to },
        tasks_done: f.done.map((t) => t.title),
        slipped: f.slipped.map((t) => t.title),
        focus_minutes: f.focus.minutes,
        focus_sessions: f.focus.sessions,
        avg_steps: f.steps.avg,
        step_goal: user.step_goal,
        water_ml_total: f.water_ml,
        habit_completion_percent: habitPct,
        workouts: f.workouts.map((w) => `${w.type} ${w.duration_min}min`),
      }),
      { type: 'object', additionalProperties: false, required: ['summary'], properties: { summary: { type: 'string' } } },
      req.log,
    );
    if (ai?.summary) return { summary: ai.summary, source: 'claude', facts: f };

    const parts = [];
    parts.push(`You finished ${f.done.length} task${f.done.length === 1 ? '' : 's'} this week${f.focus.minutes ? ` and spent ${Math.round(f.focus.minutes / 6) / 10} hours in focus` : ''}.`);
    if (habitPct !== null) parts.push(`You kept ${habitPct}% of your habits${habitPct >= 75 ? ', which is excellent consistency' : ''}.`);
    if (f.steps.avg) parts.push(`You averaged ${Number(f.steps.avg).toLocaleString()} steps a day against a goal of ${user.step_goal.toLocaleString()}.`);
    if (f.workouts.length) parts.push(`You logged ${f.workouts.length} workout${f.workouts.length > 1 ? 's' : ''}.`);
    if (f.slipped.length) parts.push(`${f.slipped.length} task${f.slipped.length > 1 ? 's' : ''} slipped; try giving ${f.slipped[0].title.length > 40 ? 'the first one' : `"${f.slipped[0].title}"`} a time block early next week.`);
    else parts.push('Nothing slipped. Keep the momentum going next week.');
    return { summary: parts.join(' '), source: 'built-in', facts: f };
  });

  app.get('/api/ai/status', { preHandler: app.auth }, async () => ({ enabled: aiEnabled(), model: aiEnabled() ? MODEL : null }));

}

