import { describe, expect, it } from 'vitest';
import {
  adherence,
  cleanStep,
  buildSessions,
  dayProgress,
  defaultDay,
  formatPrescription,
  formatSessionDate,
  isExerciseDone,
  percent,
  type CheckItem,
  type Routine,
} from '@/lib/routines';

const ex = (id: string, order: number, name = id) => ({
  id,
  order,
  sets: 4,
  reps: '8',
  restSec: 90,
  weightKg: 85,
  notes: null,
  exercise: {
    externalId: '0001',
    name,
    gifUrl: null,
    targetMuscles: [],
    bodyParts: [],
    equipments: [],
    secondaryMuscles: [],
    instructions: [],
  },
});

const routine: Routine = {
  id: 'r1',
  name: 'Plan',
  description: null,
  startDate: '2026-11-01',
  endDate: null,
  days: [
    { id: 'd2', order: 2, dayOfWeek: 3, title: 'Empuje', exercises: [ex('e3', 1)] },
    { id: 'd1', order: 1, dayOfWeek: 1, title: 'Piernas', exercises: [ex('e1', 1), ex('e2', 2)] },
  ],
};

// 14:00 locales: lejos de cualquier borde de día en cualquier zona horaria.
const at = (y: number, m: number, d: number, h = 14, min = 0) =>
  new Date(y, m - 1, d, h, min).toISOString();

const check = (
  id: string,
  dayId: string,
  exerciseId: string | null,
  completedAt: string,
): CheckItem => ({
  id,
  clientId: null,
  completedAt,
  routine: { id: 'r1', name: 'Plan' },
  day: { id: dayId, title: dayId },
  exercise: exerciseId ? { id: exerciseId, name: exerciseId } : null,
});

describe('defaultDay', () => {
  it('abre el día que corresponde a hoy', () => {
    expect(defaultDay(routine, new Date(2026, 11, 7))?.id).toBe('d1'); // lunes
    expect(defaultDay(routine, new Date(2026, 11, 9))?.id).toBe('d2'); // miércoles
  });
  it('si hoy no hay día, el primero por orden', () => {
    expect(defaultDay(routine, new Date(2026, 11, 8))?.id).toBe('d1');
  });
});

describe('dayProgress', () => {
  const day = routine.days[1]!;

  it('sin checks no hay progreso', () => {
    const p = dayProgress(day, [], '2026-12-07');
    expect(p).toMatchObject({ total: 2, completed: 0 });
  });

  it('cuenta solo los ejercicios tildados hoy y de ese día', () => {
    const checks = [
      check('c1', 'd1', 'e1', at(2026, 12, 7)),
      check('c2', 'd1', 'e2', at(2026, 12, 6)), // ayer
      check('c3', 'd2', 'e3', at(2026, 12, 7)), // otro día de la rutina
    ];
    const p = dayProgress(day, checks, '2026-12-07');
    expect(p.completed).toBe(1);
    expect(isExerciseDone(p, 'e1')).toBe(true);
    expect(isExerciseDone(p, 'e2')).toBe(false);
  });

  it('un check de día completo marca todos los ejercicios', () => {
    const p = dayProgress(day, [check('c1', 'd1', null, at(2026, 12, 7))], '2026-12-07');
    expect(p).toMatchObject({ completed: 2, dayChecks: ['c1'] });
    expect(isExerciseDone(p, 'e2')).toBe(true);
  });

  it('guarda todos los ids de checks de un mismo ejercicio', () => {
    const checks = [
      check('c1', 'd1', 'e1', at(2026, 12, 7, 10)),
      check('c2', 'd1', 'e1', at(2026, 12, 7, 11)),
    ];
    expect(dayProgress(day, checks, '2026-12-07').doneByExercise.get('e1')).toEqual(['c1', 'c2']);
  });
});

describe('historial', () => {
  const checks = [
    check('a', 'd1', 'e1', at(2026, 12, 7, 18, 12)),
    check('b', 'd1', 'e2', at(2026, 12, 7, 18, 26)),
    check('c', 'd2', 'e3', at(2026, 12, 4, 18, 4)),
    check('d', 'dX', 'eX', at(2026, 12, 1)), // día que ya no existe
  ];

  it('agrupa por fecha y día, de la más reciente a la más vieja', () => {
    const sessions = buildSessions(checks, [routine]);
    expect(sessions.map((s) => `${s.date}|${s.dayId}`)).toEqual([
      '2026-12-07|d1',
      '2026-12-04|d2',
      '2026-12-01|dX',
    ]);
    expect(sessions[0]).toMatchObject({ total: 2 });
    expect(sessions[0]!.completedIds.size).toBe(2);
    expect(sessions[2]!.total).toBeNull();
  });

  it('la adherencia ignora los días que ya no existen', () => {
    const a = adherence(buildSessions(checks, [routine]));
    expect(a).toMatchObject({ sessions: 3, done: 3, planned: 3, percent: 100 });
  });

  it('sin sesiones conocidas no calcula porcentaje', () => {
    expect(adherence(buildSessions([checks[3]!], [routine])).percent).toBeNull();
  });

  it('un día incompleto baja la adherencia', () => {
    const a = adherence(buildSessions([checks[0]!], [routine]));
    expect(a).toMatchObject({ done: 1, planned: 2, percent: 50 });
  });
});

describe('cleanStep', () => {
  it('quita el prefijo "Step:N" de ExerciseDB', () => {
    expect(cleanStep('Step:1 Apoyá la barra sobre los trapecios.')).toBe(
      'Apoyá la barra sobre los trapecios.',
    );
    expect(cleanStep('Step:12 Subí.')).toBe('Subí.');
    expect(cleanStep('step: 2 - Bajá')).toBe('Bajá');
  });
  it('no toca los pasos sin prefijo', () => {
    expect(cleanStep('Ajustá el rodillo.')).toBe('Ajustá el rodillo.');
    expect(cleanStep('Stepping forward, apoyá.')).toBe('Stepping forward, apoyá.');
  });
});

describe('formato', () => {
  it('formatPrescription', () => {
    expect(formatPrescription({ sets: 4, reps: '8', weightKg: 85 })).toBe('4 × 8 · 85 kg');
    expect(formatPrescription({ sets: 3, reps: '45 s', weightKg: null })).toBe('3 × 45 s');
    expect(formatPrescription({ sets: 3, reps: '10', weightKg: 12.5 })).toBe('3 × 10 · 12.5 kg');
  });
  it('percent', () => {
    expect(percent(3, 5)).toBe(60);
    expect(percent(0, 0)).toBe(0);
  });
  it('formatSessionDate', () => {
    expect(formatSessionDate('2026-12-07', '2026-12-07')).toBe('Hoy, Lunes 07/12/2026');
    expect(formatSessionDate('2026-12-04', '2026-12-07')).toBe('Viernes 04/12/2026');
  });
});
