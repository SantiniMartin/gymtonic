import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../../../src/lib/http-error.js';
import { CreateRoutineChecksBatchDto } from '../../../../src/modules/routines/routines.dto.js';
import { routineRepository } from '../../../../src/modules/routines/routines.repository.js';
import { routineService } from '../../../../src/modules/routines/routines.service.js';

vi.mock('../../../../src/modules/routines/routines.repository.js', () => ({
  routineRepository: {
    findChecksByClientIds: vi.fn(),
    findDaysOwnedByIds: vi.fn(),
    findExercisesByIds: vi.fn(),
    createChecksBatch: vi.fn(),
  },
}));

const MEMBER_ID = '11111111-1111-4111-8111-111111111111';
const ROUTINE_ID = '22222222-2222-4222-8222-222222222222';
const DAY_1 = '33333333-3333-4333-8333-333333333333';
const EX_1 = '44444444-4444-4444-8444-444444444444';

function makeCheckEntity(params: {
  id: string;
  clientId: string;
  routineDayId?: string;
  routineExerciseId?: string | null;
  completedAt?: Date;
}) {
  return {
    id: params.id,
    memberId: MEMBER_ID,
    routineDayId: params.routineDayId ?? DAY_1,
    routineExerciseId: params.routineExerciseId ?? null,
    clientId: params.clientId,
    completedAt: params.completedAt ?? new Date('2026-12-07T18:00:00.000Z'),
    routineDay: {
      id: params.routineDayId ?? DAY_1,
      title: 'Día 1',
      routine: { id: ROUTINE_ID, name: 'Fuerza' },
    },
    routineExercise: params.routineExerciseId
      ? {
          id: params.routineExerciseId,
          exercise: { name: 'Press banca' },
        }
      : null,
  };
}

describe('CreateRoutineChecksBatchDto', () => {
  it('parsea un lote válido con y sin routineExerciseId / completedAt', () => {
    const dto = CreateRoutineChecksBatchDto.fromBody({
      checks: [
        {
          clientId: '  off-1 ',
          routineDayId: DAY_1,
          routineExerciseId: EX_1,
          completedAt: '2026-12-07T18:00:00.000Z',
        },
        {
          clientId: 'off-2',
          routineDayId: DAY_1,
        },
      ],
    });

    expect(dto.checks).toHaveLength(2);
    expect(dto.checks[0]).toEqual({
      clientId: 'off-1',
      routineDayId: DAY_1,
      routineExerciseId: EX_1,
      completedAt: new Date('2026-12-07T18:00:00.000Z'),
    });
    expect(dto.checks[1]).toEqual({
      clientId: 'off-2',
      routineDayId: DAY_1,
      routineExerciseId: null,
    });
  });

  it('rechaza listas vacías o que superen 100 elementos', () => {
    expect(() => CreateRoutineChecksBatchDto.fromBody({ checks: [] })).toThrow(HttpError);
    const tooMany = Array.from({ length: 101 }, (_, i) => ({
      clientId: `c-${i}`,
      routineDayId: DAY_1,
    }));
    expect(() => CreateRoutineChecksBatchDto.fromBody({ checks: tooMany })).toThrow(HttpError);
  });

  it('acumula errores por índice cuando clientId, routineDayId o completedAt son inválidos', () => {
    const futureIso = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    try {
      CreateRoutineChecksBatchDto.fromBody({
        checks: [
          { clientId: '', routineDayId: 'no-uuid' },
          { clientId: 'ok', routineDayId: DAY_1, completedAt: futureIso },
        ],
      });
      expect.fail('debería lanzar');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      expect((err as HttpError).status).toBe(400);
      expect((err as HttpError).details).toEqual([
        'checks[0].clientId: debe ser texto de 1 a 64 caracteres',
        'checks[0].routineDayId: debe ser un UUID válido',
        'checks[1].completedAt: debe ser una fecha ISO válida no futura',
      ]);
    }
  });
});

describe('RoutineService.createChecksBatch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('crea los checks nuevos sin N+1 y devuelve los conteos correctos', async () => {
    vi.mocked(routineRepository.findChecksByClientIds).mockResolvedValue([]);
    vi.mocked(routineRepository.findDaysOwnedByIds).mockResolvedValue([{ id: DAY_1 }]);
    vi.mocked(routineRepository.findExercisesByIds).mockResolvedValue([
      { id: EX_1, routineDayId: DAY_1 },
    ]);
    vi.mocked(routineRepository.createChecksBatch).mockResolvedValue({
      createdCount: 2,
      checks: [
        makeCheckEntity({ id: 'chk-1', clientId: 'off-1', routineExerciseId: EX_1 }) as never,
        makeCheckEntity({ id: 'chk-2', clientId: 'off-2' }) as never,
      ],
    });

    const dto = CreateRoutineChecksBatchDto.fromBody({
      checks: [
        { clientId: 'off-1', routineDayId: DAY_1, routineExerciseId: EX_1 },
        { clientId: 'off-2', routineDayId: DAY_1 },
      ],
    });

    const result = await routineService.createChecksBatch(MEMBER_ID, dto);

    expect(result.createdCount).toBe(2);
    expect(result.existingCount).toBe(0);
    expect(result.items.map((i) => i.clientId)).toEqual(['off-1', 'off-2']);
    expect(routineRepository.findDaysOwnedByIds).toHaveBeenCalledOnce();
    expect(routineRepository.findExercisesByIds).toHaveBeenCalledOnce();
  });

  it('no inserta nada cuando todo el lote ya fue sincronizado previamente', async () => {
    vi.mocked(routineRepository.findChecksByClientIds).mockResolvedValue([
      makeCheckEntity({ id: 'chk-1', clientId: 'off-1' }) as never,
    ]);

    const dto = CreateRoutineChecksBatchDto.fromBody({
      checks: [{ clientId: 'off-1', routineDayId: DAY_1 }],
    });

    const result = await routineService.createChecksBatch(MEMBER_ID, dto);

    expect(result.createdCount).toBe(0);
    expect(result.existingCount).toBe(1);
    expect(routineRepository.findDaysOwnedByIds).not.toHaveBeenCalled();
    expect(routineRepository.createChecksBatch).not.toHaveBeenCalled();
  });

  it('deduplica clientId repetidos dentro del mismo lote', async () => {
    vi.mocked(routineRepository.findChecksByClientIds).mockResolvedValue([]);
    vi.mocked(routineRepository.findDaysOwnedByIds).mockResolvedValue([{ id: DAY_1 }]);
    vi.mocked(routineRepository.createChecksBatch).mockResolvedValue({
      createdCount: 1,
      checks: [makeCheckEntity({ id: 'chk-1', clientId: 'off-dup' }) as never],
    });

    const dto = CreateRoutineChecksBatchDto.fromBody({
      checks: [
        { clientId: 'off-dup', routineDayId: DAY_1 },
        { clientId: 'off-dup', routineDayId: DAY_1 },
      ],
    });

    const result = await routineService.createChecksBatch(MEMBER_ID, dto);

    expect(routineRepository.createChecksBatch).toHaveBeenCalledWith(MEMBER_ID, [
      expect.objectContaining({ clientId: 'off-dup' }),
    ]);
    expect(result.createdCount).toBe(1);
    expect(result.existingCount).toBe(1);
    expect(result.items).toHaveLength(2);
  });

  it('lanza 404 si un día o ejercicio del lote no pertenece al alumno', async () => {
    vi.mocked(routineRepository.findChecksByClientIds).mockResolvedValue([]);
    vi.mocked(routineRepository.findDaysOwnedByIds).mockResolvedValue([]);

    const dto = CreateRoutineChecksBatchDto.fromBody({
      checks: [{ clientId: 'off-1', routineDayId: DAY_1 }],
    });

    await expect(routineService.createChecksBatch(MEMBER_ID, dto)).rejects.toMatchObject({
      status: 404,
    });
    expect(routineRepository.createChecksBatch).not.toHaveBeenCalled();
  });
});
