import { describe, expect, it } from 'vitest';
import {
  formatCountdown,
  formatLongDate,
  greeting,
  localDateKey,
  pickNextSession,
  pickTodayWorkout,
  secondsLeft,
  shortToken,
  summarizeMembership,
  summarizeWeight,
  type Invoice,
  type ProgressEntry,
  type Routine,
  type WeeklySlot,
} from '@/lib/home';

// Lunes 7 de diciembre de 2026, 17:00 (hora local).
const MONDAY = new Date(2026, 11, 7, 17, 0, 0);

const invoice = (over: Partial<Invoice>): Invoice => ({
  id: 'i',
  period: '2026-12',
  amount: 30000,
  dueDate: '2026-12-10',
  status: 'PENDING',
  paidAt: null,
  ...over,
});

describe('summarizeMembership', () => {
  it('sin cuotas', () => {
    expect(summarizeMembership([], MONDAY).state).toBe('none');
  });

  it('con una cuota vencida está con deuda y muestra la más antigua', () => {
    const s = summarizeMembership(
      [
        invoice({ id: 'b', dueDate: '2026-12-01', status: 'OVERDUE' }),
        invoice({ id: 'a', dueDate: '2026-11-01', status: 'OVERDUE' }),
      ],
      MONDAY,
    );
    expect(s.state).toBe('overdue');
    expect(s.invoice?.id).toBe('a');
    expect(s.overdueCount).toBe(2);
  });

  it('una pendiente que vence en 3 días está próxima a vencer', () => {
    expect(summarizeMembership([invoice({ dueDate: '2026-12-10' })], MONDAY).state).toBe(
      'due-soon',
    );
  });

  it('una pendiente lejana está al día', () => {
    expect(summarizeMembership([invoice({ dueDate: '2027-01-10' })], MONDAY).state).toBe('ok');
  });

  it('todo pagado: al día, muestra la última cuota y no hay vencimiento', () => {
    const s = summarizeMembership(
      [
        invoice({ id: 'old', dueDate: '2026-11-10', status: 'PAID' }),
        invoice({ id: 'new', dueDate: '2026-12-10', status: 'PAID' }),
      ],
      MONDAY,
    );
    expect(s).toMatchObject({ state: 'ok', nextDueDate: null });
    expect(s.invoice?.id).toBe('new');
  });
});

describe('summarizeWeight', () => {
  const entry = (date: string, weightKg: number | null, bmi: number | null = null) =>
    ({ id: date, date, weightKg, heightCm: null, bmi }) as ProgressEntry;

  it('sin registros devuelve null', () => {
    expect(summarizeWeight([])).toBeNull();
    expect(summarizeWeight([entry('2026-12-01', null)])).toBeNull();
  });

  it('un solo registro no tiene variación', () => {
    expect(summarizeWeight([entry('2026-12-01', 78.4, 24.7)])).toEqual({
      weightKg: 78.4,
      deltaKg: null,
      bmi: 24.7,
      date: '2026-12-01',
    });
  });

  it('calcula la variación contra el registro anterior con peso, redondeada a 1 decimal', () => {
    const s = summarizeWeight([
      entry('2026-11-01', 79.6),
      entry('2026-11-15', null),
      entry('2026-12-01', 78.4),
    ]);
    expect(s?.deltaKg).toBe(-1.2);
  });
});

describe('pickTodayWorkout', () => {
  const routines: Routine[] = [
    {
      id: 'r1',
      name: 'Fuerza',
      days: [
        {
          id: 'd-lun',
          order: 1,
          dayOfWeek: 1,
          title: 'Día 1',
          exercises: [
            {
              id: 'e2',
              order: 2,
              sets: 4,
              reps: '10',
              restSec: 90,
              weightKg: 28,
              exercise: { name: 'Peso muerto' },
            },
            {
              id: 'e1',
              order: 1,
              sets: 4,
              reps: '8',
              restSec: 120,
              weightKg: 85,
              exercise: { name: 'Sentadilla' },
            },
          ],
        },
      ],
    },
  ];

  it('elige el día que coincide con hoy y ordena los ejercicios', () => {
    const w = pickTodayWorkout(routines, [], MONDAY);
    expect(w?.day.title).toBe('Día 1');
    expect(w?.day.exercises.map((e) => e.id)).toEqual(['e1', 'e2']);
    expect(w).toMatchObject({ total: 2, completed: 0 });
  });

  it('cuenta los ejercicios marcados hoy', () => {
    const w = pickTodayWorkout(
      routines,
      [{ day: { id: 'd-lun' }, exercise: { id: 'e1' } }],
      MONDAY,
    );
    expect(w).toMatchObject({ total: 2, completed: 1 });
    expect(w?.completedIds.has('e1')).toBe(true);
  });

  it('un check del día completo marca todos los ejercicios', () => {
    const w = pickTodayWorkout(routines, [{ day: { id: 'd-lun' }, exercise: null }], MONDAY);
    expect(w).toMatchObject({ total: 2, completed: 2 });
  });

  it('ignora los checks de otro día', () => {
    const w = pickTodayWorkout(routines, [{ day: { id: 'otro' }, exercise: { id: 'e1' } }], MONDAY);
    expect(w?.completed).toBe(0);
  });

  it('si hoy no hay día programado devuelve null', () => {
    expect(pickTodayWorkout(routines, [], new Date(2026, 11, 8))).toBeNull();
  });
});

describe('pickNextSession', () => {
  const slot = (id: string, dayOfWeek: number, startTime: string, endTime: string): WeeklySlot => ({
    id,
    dayOfWeek,
    startTime,
    endTime,
  });

  it('sin franjas devuelve null', () => {
    expect(pickNextSession([], MONDAY)).toBeNull();
  });

  it('prefiere la de hoy si todavía no terminó', () => {
    const s = pickNextSession(
      [slot('mie', 3, '18:00', '19:30'), slot('hoy', 1, '18:00', '19:30')],
      MONDAY,
    );
    expect(s).toMatchObject({ inDays: 0 });
    expect(s?.slot.id).toBe('hoy');
  });

  it('si la de hoy ya terminó pasa a la siguiente de la semana', () => {
    const s = pickNextSession(
      [slot('hoy', 1, '08:00', '09:00'), slot('mie', 3, '18:00', '19:30')],
      MONDAY,
    );
    expect(s?.slot.id).toBe('mie');
    expect(s?.inDays).toBe(2);
  });

  it('si es la única y ya terminó, vuelve en 7 días', () => {
    const s = pickNextSession([slot('hoy', 1, '08:00', '09:00')], MONDAY);
    expect(s?.inDays).toBe(7);
  });
});

describe('QR', () => {
  it('secondsLeft redondea hacia arriba y no baja de 0', () => {
    const exp = '2026-12-07T20:00:30.200Z';
    expect(secondsLeft(exp, Date.parse('2026-12-07T20:00:00.000Z'))).toBe(31);
    expect(secondsLeft(exp, Date.parse('2026-12-07T20:01:00.000Z'))).toBe(0);
  });

  it('formatCountdown', () => {
    expect(formatCountdown(42)).toBe('00:42');
    expect(formatCountdown(60)).toBe('01:00');
    expect(formatCountdown(0)).toBe('00:00');
  });

  it('shortToken abrevia solo tokens largos', () => {
    expect(shortToken('abc')).toBe('abc');
    expect(shortToken('a'.repeat(10) + 'x'.repeat(50) + 'b'.repeat(8))).toBe(
      `${'a'.repeat(10)}…${'b'.repeat(8)}`,
    );
  });
});

describe('fechas', () => {
  it('localDateKey usa la fecha local', () => {
    expect(localDateKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });

  it('formatLongDate', () => {
    expect(formatLongDate(MONDAY)).toBe('Lunes 7 de diciembre');
  });

  it('greeting según la hora', () => {
    expect(greeting(new Date(2026, 0, 1, 9))).toBe('Buen día');
    expect(greeting(new Date(2026, 0, 1, 15))).toBe('Buenas tardes');
    expect(greeting(new Date(2026, 0, 1, 22))).toBe('Buenas noches');
  });
});
