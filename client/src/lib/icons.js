// Line icons used in place of decorative emoji (insights, badges, XP rules, water sizes).
import {
  Footprints, CalendarDays, Dumbbell, Headphones, Sparkles, Droplets, Timer, Trophy, Target, Rocket, Map,
  Flame, Mountain, Waves, PersonStanding, Moon, NotebookPen, Handshake, CheckCircle2, Sunrise, Coffee, GlassWater, Milk,
} from 'lucide-vue-next';

export const INSIGHT_ICONS = {
  steps_tasks: Footprints, meetings_steps: CalendarDays, workout_tasks: Dumbbell, focus_tasks: Headphones,
  habits_focus: Sparkles, water_distraction: Droplets, estimates: Timer, best_day: Trophy,
};

export const BADGE_ICONS = {
  first_task: Target, task_50: Rocket, planner: Map, streak_7: Flame, streak_30: Mountain, focus_10: Headphones,
  focus_600: Waves, steps_10k: Footprints, step_goal_7: PersonStanding, hydrated_7: Droplets, athlete: Dumbbell,
  reviewer: Moon, journal_7: NotebookPen, team: Handshake,
};

export { CheckCircle2, Sparkles, Headphones, Footprints, Droplets, Dumbbell, Sunrise, Moon, NotebookPen, Coffee, GlassWater, Milk };
