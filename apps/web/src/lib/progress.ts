/** Mi progreso: resumen de los controles físicos y validación del formulario. */
import type { ProgressEntry } from './home';

export interface Measurement extends ProgressEntry {
  age: number | null;
  notes: string | null;
}

/** Mismos rangos que valida el API. */
export const WEIGHT_RANGE = { min: 20, max: 300 } as const;
export const HEIGHT_RANGE = { min: 50, max: 250 } as const;

export const byDate = (entries: Measurement[]): Measurement[] =>
  [...entries].sort((a, b) => a.date.localeCompare(b.date));

/** Categorías de IMC de la OMS para adultos. */
export function bmiLabel(bmi: number): string {
  if (bmi < 18.5) return 'Bajo peso';
  if (bmi < 25) return 'Rango saludable';
  if (bmi < 30) return 'Sobrepeso';
  return 'Obesidad';
}

/** Último valor conocido de cada dato (no todos los controles traen peso y altura). */
export function summarize(entries: Measurement[]) {
  const sorted = byDate(entries);
  const last = <K extends 'weightKg' | 'heightCm' | 'bmi' | 'age'>(field: K) =>
    sorted.filter((e) => e[field] !== null).at(-1) ?? null;

  const weights = sorted.filter((e) => e.weightKg !== null);
  const first = weights[0];
  const current = weights.at(-1);

  return {
    weight: current?.weightKg ?? null,
    /** Cambio desde el primer control con peso. */
    weightChange:
      first && current && first !== current ? current.weightKg! - first.weightKg! : null,
    since: first?.date ?? null,
    height: last('heightCm')?.heightCm ?? null,
    heightDate: last('heightCm')?.date ?? null,
    bmi: last('bmi')?.bmi ?? null,
    age: last('age')?.age ?? null,
    count: sorted.length,
  };
}

export interface MeasurementForm {
  date: string;
  weight: string;
  height: string;
  notes: string;
}

/** Acepta coma o punto decimal; vacío es "no informado". */
export const parseDecimal = (value: string): number | null =>
  value.trim() === '' ? null : Number(value.trim().replace(',', '.'));

export function formErrors(form: MeasurementForm, today: string): string[] {
  const errors: string[] = [];
  if (!form.date) errors.push('Elegí la fecha del control.');
  else if (form.date > today) errors.push('La fecha no puede ser futura.');

  const weight = parseDecimal(form.weight);
  const height = parseDecimal(form.height);
  const outOfRange = (n: number | null, r: { min: number; max: number }) =>
    n !== null && !(n >= r.min && n <= r.max);

  if (outOfRange(weight, WEIGHT_RANGE)) {
    errors.push(`El peso debe estar entre ${WEIGHT_RANGE.min} y ${WEIGHT_RANGE.max} kg.`);
  }
  if (outOfRange(height, HEIGHT_RANGE)) {
    errors.push(`La altura debe estar entre ${HEIGHT_RANGE.min} y ${HEIGHT_RANGE.max} cm.`);
  }
  if (weight === null && height === null) errors.push('Cargá el peso o la altura.');
  return errors;
}

export const bodyOf = (form: MeasurementForm) => ({
  date: form.date,
  weightKg: parseDecimal(form.weight),
  heightCm: parseDecimal(form.height),
  notes: form.notes.trim() || null,
});

export type Metric = 'weight' | 'bmi';

export const chartPoints = (entries: Measurement[], metric: Metric) =>
  byDate(entries).flatMap((e) => {
    const value = metric === 'weight' ? e.weightKg : e.bmi;
    return value === null ? [] : [{ date: e.date, value }];
  });
