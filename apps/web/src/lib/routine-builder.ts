/** Constructor de rutinas del entrenador: borrador editable y resúmenes de la bandeja. */
import { exerciseName, muscleLabel } from './exercise-i18n';
import { parseDateKey } from './home';
import type { ExerciseInfo, Routine } from './routines';

export interface TrainerRoutine extends Routine {
  memberId: string;
  active: boolean;
}

export interface ExerciseDraft {
  /** Identidad en pantalla (una fila nueva todavía no tiene `id`). */
  key: number;
  id?: string;
  exerciseExternalId: string;
  name: string;
  muscle: string;
  sets: string;
  reps: string;
  weightKg: string;
  restSec: string;
  notes: string;
}

export interface DayDraft {
  key: number;
  id?: string;
  title: string;
  dayOfWeek: number | null;
  exercises: ExerciseDraft[];
}

export interface RoutineDraft {
  memberId: string;
  name: string;
  description: string;
  startDate: string;
  endDate: string;
  active: boolean;
  days: DayDraft[];
}

let lastKey = 0;
const nextKey = () => ++lastKey;

export const newDay = (position: number): DayDraft => ({
  key: nextKey(),
  title: `Día ${position}`,
  dayOfWeek: null,
  exercises: [],
});

const exerciseTexts = (exercise: ExerciseInfo) => ({
  exerciseExternalId: exercise.externalId,
  name: exerciseName(exercise),
  muscle: exercise.targetMuscles[0] ? muscleLabel(exercise.targetMuscles[0]) : '',
});

/** Fila nueva con valores de partida que el entrenador ajusta. */
export const newExercise = (exercise: ExerciseInfo): ExerciseDraft => ({
  key: nextKey(),
  ...exerciseTexts(exercise),
  sets: '4',
  reps: '10',
  weightKg: '',
  restSec: '90',
  notes: '',
});

export const emptyDraft = (memberId: string, today: string): RoutineDraft => ({
  memberId,
  name: '',
  description: '',
  startDate: today,
  endDate: '',
  active: true,
  days: [newDay(1)],
});

const text = (value: number | null) => (value === null ? '' : String(value));

export const draftFrom = (routine: TrainerRoutine): RoutineDraft => ({
  memberId: routine.memberId,
  name: routine.name,
  description: routine.description ?? '',
  startDate: routine.startDate,
  endDate: routine.endDate ?? '',
  active: routine.active,
  days: [...routine.days]
    .sort((a, b) => a.order - b.order)
    .map((day) => ({
      key: nextKey(),
      id: day.id,
      title: day.title,
      dayOfWeek: day.dayOfWeek,
      exercises: [...day.exercises]
        .sort((a, b) => a.order - b.order)
        .map((e) => ({
          key: nextKey(),
          id: e.id,
          ...exerciseTexts(e.exercise),
          sets: String(e.sets),
          reps: e.reps,
          weightKg: text(e.weightKg),
          restSec: text(e.restSec),
          notes: e.notes ?? '',
        })),
    })),
});

const optionalNumber = (value: string) => (value.trim() === '' ? null : Number(value));

/** Cuerpo de `POST`/`PUT`. Los `id` hacen que el API actualice en lugar de recrear. */
export function payloadOf(draft: RoutineDraft) {
  return {
    name: draft.name.trim(),
    description: draft.description.trim() || null,
    startDate: draft.startDate,
    endDate: draft.endDate || null,
    active: draft.active,
    days: draft.days.map((day, i) => ({
      ...(day.id && { id: day.id }),
      order: i + 1,
      title: day.title.trim(),
      dayOfWeek: day.dayOfWeek,
      exercises: day.exercises.map((e, j) => ({
        ...(e.id && { id: e.id }),
        exerciseExternalId: e.exerciseExternalId,
        order: j + 1,
        sets: Number(e.sets),
        reps: e.reps.trim(),
        weightKg: optionalNumber(e.weightKg),
        restSec: optionalNumber(e.restSec),
        notes: e.notes.trim() || null,
      })),
    })),
  };
}

const isInt = (value: string, min: number, max: number) => {
  const n = Number(value);
  return value.trim() !== '' && Number.isInteger(n) && n >= min && n <= max;
};

/** Lo que falta para poder guardar, en el orden en que aparece en pantalla. */
export function draftErrors(draft: RoutineDraft): string[] {
  const errors: string[] = [];
  if (!draft.name.trim()) errors.push('Poné un nombre al plan.');
  if (!draft.memberId) errors.push('Elegí el alumno.');
  if (!draft.startDate) errors.push('Elegí la fecha de inicio.');
  if (draft.endDate && draft.endDate < draft.startDate) {
    errors.push('La vigencia no puede terminar antes de empezar.');
  }
  if (draft.days.length === 0) errors.push('Agregá al menos un día.');

  draft.days.forEach((day, i) => {
    const where = `Día ${i + 1}`;
    if (!day.title.trim()) errors.push(`${where}: poné un título.`);
    if (day.exercises.length === 0) errors.push(`${where}: sumá al menos un ejercicio.`);
    for (const e of day.exercises) {
      const bad = [
        !isInt(e.sets, 1, 100) && 'series (1 a 100)',
        (!e.reps.trim() || e.reps.trim().length > 20) && 'repeticiones',
        e.weightKg.trim() !== '' &&
          !(Number(e.weightKg) >= 0 && Number(e.weightKg) <= 1000) &&
          'peso (0 a 1000 kg)',
        e.restSec.trim() !== '' && !isInt(e.restSec, 0, 3600) && 'descanso (0 a 3600 s)',
      ].filter(Boolean);
      if (bad.length > 0) errors.push(`${where}, ${e.name}: revisá ${bad.join(', ')}.`);
    }
  });
  return errors;
}

// ───────────────────────── Bandeja ─────────────────────────

export function routineStructure(routine: Routine) {
  const exercises = routine.days.flatMap((d) => d.exercises);
  return {
    days: routine.days.length,
    exercises: exercises.length,
    sets: exercises.reduce((sum, e) => sum + e.sets, 0),
  };
}

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) =>
  Math.round((parseDateKey(to).getTime() - parseDateKey(from).getTime()) / DAY_MS);

/** "Semana 6 de 12 · Vigente" · "Ciclo cerrado" */
export function validityLabel(routine: TrainerRoutine, today: string): string {
  if (!routine.active) return 'Ciclo cerrado';
  if (today < routine.startDate) return 'Todavía no empezó';
  if (routine.endDate && today > routine.endDate) return 'Vigencia vencida';
  const week = Math.floor(daysBetween(routine.startDate, today) / 7) + 1;
  if (!routine.endDate) return `Semana ${week} · Sin fecha de fin`;
  const total = Math.ceil((daysBetween(routine.startDate, routine.endDate) + 1) / 7);
  return `Semana ${week} de ${total} · Vigente`;
}
