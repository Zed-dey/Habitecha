// Built-in workout types. Users can add their own (app.user.workout_types).
export const BUILT_IN_WORKOUTS = [
  { v: 'Run', e: '🏃' }, { v: 'Walk', e: '🚶' }, { v: 'Cycling', e: '🚴' }, { v: 'Strength', e: '🏋️' },
  { v: 'Yoga', e: '🧘' }, { v: 'Pilates', e: '🤸' }, { v: 'Swim', e: '🏊' }, { v: 'HIIT', e: '⚡' }, { v: 'Sport', e: '⚽' },
];

/** Built-in and the user's own workout types, as [{ v: name, e: emoji, custom? }] */
export const workoutTypes = (user) => [
  ...BUILT_IN_WORKOUTS,
  ...(user?.workout_types || []).map((c) => ({ v: c.name, e: c.emoji, custom: true })),
];
