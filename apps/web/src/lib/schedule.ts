/** Franja horaria de un día de la semana. `dayOfWeek`: 0 = domingo … 6 = sábado (igual que la API). */
export interface TimeSlot {
  dayOfWeek: number;
  /** Formato HH:mm */
  startTime: string;
  endTime: string;
}

/** Días que el diseño permite elegir (Figma 29: "Lunes a Sábado"). */
export const WEEK_DAYS = [
  { value: 1, label: 'Lunes', short: 'Lun' },
  { value: 2, label: 'Martes', short: 'Mar' },
  { value: 3, label: 'Miércoles', short: 'Mié' },
  { value: 4, label: 'Jueves', short: 'Jue' },
  { value: 5, label: 'Viernes', short: 'Vie' },
  { value: 6, label: 'Sábado', short: 'Sáb' },
] as const;

const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const DAY_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export const dayName = (day: number) => DAY_NAMES[day] ?? '';
export const dayShort = (day: number) => DAY_SHORT[day] ?? '';

/** "18:00" → 1080 */
export function toMinutes(time: string): number {
  const [h = '0', m = '0'] = time.split(':');
  return Number(h) * 60 + Number(m);
}

/** 90 → "1 h 30 min" · 60 → "1 h" · 45 → "45 min" */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export const slotDuration = (slot: Pick<TimeSlot, 'startTime' | 'endTime'>) =>
  toMinutes(slot.endTime) - toMinutes(slot.startTime);

/** Opciones de hora cada `stepMinutes`, de 05:00 a 23:30 por defecto. */
export function timeOptions(stepMinutes = 30, fromHour = 5, toHour = 23): string[] {
  const options: string[] = [];
  for (let m = fromHour * 60; m <= toHour * 60 + 30; m += stepMinutes) {
    options.push(
      `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`,
    );
  }
  return options;
}

/** Dos franjas del mismo día se superponen si comparten algún minuto (tocarse en el borde no cuenta). */
export function slotsOverlap(a: TimeSlot, b: TimeSlot): boolean {
  return (
    a.dayOfWeek === b.dayOfWeek &&
    toMinutes(a.startTime) < toMinutes(b.endTime) &&
    toMinutes(b.startTime) < toMinutes(a.endTime)
  );
}

/**
 * Valida una franja contra las ya cargadas. Devuelve el mensaje de error o `null` si es válida.
 * `ignoreIndex` excluye la franja que se está editando.
 */
export function validateSlot(
  slot: TimeSlot,
  existing: TimeSlot[],
  ignoreIndex?: number,
): string | null {
  if (!WEEK_DAYS.some((d) => d.value === slot.dayOfWeek)) return 'Elegí un día de la semana.';
  if (!slot.startTime || !slot.endTime) return 'Elegí la hora de inicio y de fin.';
  if (toMinutes(slot.startTime) >= toMinutes(slot.endTime)) {
    return 'La hora de fin tiene que ser posterior a la de inicio.';
  }
  const clash = existing.find((other, i) => i !== ignoreIndex && slotsOverlap(slot, other));
  if (clash) {
    return `Se superpone con tu franja del ${dayName(clash.dayOfWeek).toLowerCase()} de ${clash.startTime} a ${clash.endTime}.`;
  }
  return null;
}

/** Ordena por día (lunes primero, domingo al final) y por hora de inicio. */
export function sortSlots<T extends TimeSlot>(slots: readonly T[]): T[] {
  const weekOrder = (d: number) => (d === 0 ? 7 : d);
  return [...slots].sort(
    (a, b) =>
      weekOrder(a.dayOfWeek) - weekOrder(b.dayOfWeek) || a.startTime.localeCompare(b.startTime),
  );
}

/** ¿Alguna franja de disponibilidad del entrenador cubre completa la franja del socio? */
export function isSlotCovered(slot: TimeSlot, availability: readonly TimeSlot[]): boolean {
  return availability.some(
    (a) =>
      a.dayOfWeek === slot.dayOfWeek && a.startTime <= slot.startTime && a.endTime >= slot.endTime,
  );
}

export interface Compatibility {
  /** 0–100: porcentaje de las franjas del socio que el entrenador cubre completas. */
  percent: number;
  covered: TimeSlot[];
  uncovered: TimeSlot[];
}

/**
 * Compatibilidad entre los horarios del socio y la disponibilidad del entrenador.
 * Usa la misma regla de cobertura que la API (`isTrainerCompatible`), pero en lugar de un
 * sí/no devuelve el porcentaje de franjas cubiertas para poder ordenar y mostrar el avance.
 * Sin franjas cargadas no hay nada que comparar: 100%.
 */
export function computeCompatibility(
  slots: readonly TimeSlot[],
  availability: readonly TimeSlot[],
): Compatibility {
  if (slots.length === 0) return { percent: 100, covered: [], uncovered: [] };
  const covered = slots.filter((s) => isSlotCovered(s, availability));
  const uncovered = slots.filter((s) => !isSlotCovered(s, availability));
  return { percent: Math.round((covered.length / slots.length) * 100), covered, uncovered };
}

/**
 * Resume la disponibilidad agrupando días consecutivos con el mismo rango:
 * `Lun a Vie 16:00–21:00 · Sáb 09:00–13:00`.
 */
export function summarizeAvailability(availability: readonly TimeSlot[]): string {
  const sorted = sortSlots(availability);
  const groups: { from: number; to: number; range: string }[] = [];
  for (const slot of sorted) {
    const range = `${slot.startTime}–${slot.endTime}`;
    const last = groups[groups.length - 1];
    if (
      last &&
      last.range === range &&
      (slot.dayOfWeek === last.to + 1 || (slot.dayOfWeek === 0 && last.to === 6))
    ) {
      last.to = slot.dayOfWeek;
    } else {
      groups.push({ from: slot.dayOfWeek, to: slot.dayOfWeek, range });
    }
  }
  return groups
    .map((g) =>
      g.from === g.to
        ? `${dayShort(g.from)} ${g.range}`
        : `${dayShort(g.from)} a ${dayShort(g.to)} ${g.range}`,
    )
    .join(' · ');
}
