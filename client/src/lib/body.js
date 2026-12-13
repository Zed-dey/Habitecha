// Weight, height and BMI helpers. Values are stored in kg and cm.
export const KG_PER_LB = 0.45359237;
export const CM_PER_IN = 2.54;

export const toDisplayWeight = (kg, units) => (units === 'imperial' ? kg / KG_PER_LB : kg);
export const fromDisplayWeight = (v, units) => (units === 'imperial' ? v * KG_PER_LB : v);
export const weightUnit = (units) => (units === 'imperial' ? 'lb' : 'kg');
export const fmtWeight = (kg, units, digits = 1) => `${toDisplayWeight(kg, units).toFixed(digits)} ${weightUnit(units)}`;

export function fmtHeight(cm, units) {
  if (!cm) return '';
  if (units !== 'imperial') return `${Math.round(cm)} cm`;
  const totalIn = Math.round(cm / CM_PER_IN);
  return `${Math.floor(totalIn / 12)}′ ${totalIn % 12}″`;
}

export function bmi(kg, cm) {
  if (!kg || !cm) return null;
  const m = cm / 100;
  return kg / (m * m);
}

// WHO adult categories.
export const BMI_BANDS = [
  { max: 18.5, label: 'Underweight', color: 'var(--blue)' },
  { max: 25, label: 'Healthy weight', color: 'var(--mint)' },
  { max: 30, label: 'Overweight', color: 'var(--amber)' },
  { max: Infinity, label: 'Obese', color: 'var(--red)' },
];
export const bmiBand = (v) => BMI_BANDS.find((b) => v < b.max);

/** Weight range (kg) that keeps BMI between 18.5 and 24.9 at this height. */
export function healthyRange(cm) {
  const m2 = (cm / 100) ** 2;
  return [18.5 * m2, 24.9 * m2];
}
