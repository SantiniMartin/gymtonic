import { describe, expect, it, vi } from 'vitest';
import type { RoutineDayInput } from '../../../../src/modules/routines/routines.dto.js';
import { syncRoutineDays } from '../../../../src/modules/routines/routines.repository.js';

const exercise = (exerciseExternalId: string, id?: string) => ({
  ...(id && { id }),
  exerciseExternalId,
  order: 1,
  sets: 4,
  reps: '8',
  restSec: null,
  weightKg: null,
  notes: null,
});

function fakeTx() {
  return {
    routineDay: {
      findMany: vi.fn().mockResolvedValue([
        {
          id: 'day-1',
          exercises: [
            { id: 'ex-1', exerciseExternalId: 'squat' },
            { id: 'ex-2', exerciseExternalId: 'press' },
          ],
        },
        { id: 'day-2', exercises: [] },
      ]),
      deleteMany: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
    routineExercise: { deleteMany: vi.fn(), update: vi.fn(), create: vi.fn() },
  };
}

const run = async (days: RoutineDayInput[]) => {
  const tx = fakeTx();
  await syncRoutineDays(tx as never, 'r-1', days);
  return tx;
};

describe('syncRoutineDays', () => {
  it('actualiza en el lugar lo que sigue y borra solo lo que se quitó', async () => {
    const tx = await run([
      {
        id: 'day-1',
        order: 1,
        dayOfWeek: 1,
        title: 'Piernas',
        exercises: [exercise('squat', 'ex-1'), exercise('curl')],
      },
    ]);

    expect(tx.routineDay.deleteMany).toHaveBeenCalledWith({
      where: { routineId: 'r-1', id: { notIn: ['day-1'] } },
    });
    expect(tx.routineExercise.deleteMany).toHaveBeenCalledWith({
      where: { routineDayId: 'day-1', id: { notIn: ['ex-1'] } },
    });
    expect(tx.routineExercise.update).toHaveBeenCalledOnce();
    expect(tx.routineExercise.create).toHaveBeenCalledOnce();
    expect(tx.routineDay.create).not.toHaveBeenCalled();
    // Primero a un orden temporal, para no chocar con el índice único.
    expect(tx.routineDay.update.mock.calls[0]![0]).toEqual({
      where: { id: 'day-1' },
      data: { order: -1 },
    });
  });

  it('no reutiliza la fila si el ejercicio cambió, ni ids de otra rutina', async () => {
    const tx = await run([
      {
        id: 'day-1',
        order: 1,
        dayOfWeek: null,
        title: 'Piernas',
        exercises: [exercise('deadlift', 'ex-1')],
      },
      { id: 'ajeno', order: 2, dayOfWeek: null, title: 'Nuevo', exercises: [exercise('curl')] },
    ]);

    expect(tx.routineExercise.update).not.toHaveBeenCalled();
    expect(tx.routineExercise.create).toHaveBeenCalledOnce();
    expect(tx.routineDay.create).toHaveBeenCalledOnce();
    expect(tx.routineDay.deleteMany.mock.calls[0]![0].where.id).toEqual({ notIn: ['day-1'] });
  });
});
