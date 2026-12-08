import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../../../src/lib/http-error.js';
import { exerciseService } from '../../../../src/modules/exercises/exercises.service.js';
import {
  CreateTrainerRoutineDto,
  ListTrainerRoutinesQueryDto,
  UpdateTrainerRoutineDto,
} from '../../../../src/modules/routines/routines.dto.js';
import { routineRepository } from '../../../../src/modules/routines/routines.repository.js';
import { routineService } from '../../../../src/modules/routines/routines.service.js';

vi.mock('../../../../src/modules/routines/routines.repository.js', () => ({
  routineRepository: {
    findMemberForAssignment: vi.fn(),
    findByTrainer: vi.fn(),
    findOwnedByTrainer: vi.fn(),
    createForTrainer: vi.fn(),
    updateForTrainer: vi.fn(),
    deleteById: vi.fn(),
  },
}));

vi.mock('../../../../src/modules/exercises/exercises.service.js', () => ({
  exerciseService: {
    getById: vi.fn(),
  },
}));

const TRAINER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_TRAINER_ID = '22222222-2222-4222-8222-222222222222';
const MEMBER_ID = '33333333-3333-4333-8333-333333333333';
const ROUTINE_ID = '44444444-4444-4444-8444-444444444444';
const DAY_ID = '55555555-5555-4555-8555-555555555555';
const ROUTINE_EX_ID = '66666666-6666-4666-8666-666666666666';

const exerciseCache = {
  externalId: 'ex-001',
  name: 'Press banca',
  gifUrl: 'https://cdn.example.com/press.gif',
  targetMuscles: ['pectorals'],
  bodyParts: ['chest'],
  equipments: ['barbell'],
  secondaryMuscles: ['triceps'],
  instructions: ['Bajar al pecho', 'Empujar arriba'],
  fetchedAt: new Date('2026-12-01T10:00:00.000Z'),
};

function routineEntity(overrides: Record<string, unknown> = {}) {
  return {
    id: ROUTINE_ID,
    name: 'Fuerza',
    description: 'Plan mensual',
    trainerId: TRAINER_ID,
    memberId: MEMBER_ID,
    startDate: new Date('2026-12-01T00:00:00.000Z'),
    endDate: null,
    active: true,
    createdAt: new Date('2026-12-01T10:00:00.000Z'),
    updatedAt: new Date('2026-12-01T10:00:00.000Z'),
    days: [
      {
        id: DAY_ID,
        routineId: ROUTINE_ID,
        order: 1,
        dayOfWeek: 1,
        title: 'Pecho',
        exercises: [
          {
            id: ROUTINE_EX_ID,
            routineDayId: DAY_ID,
            exerciseExternalId: 'ex-001',
            order: 1,
            sets: 4,
            reps: '10',
            restSec: 90,
            weightKg: { toNumber: () => 50 },
            notes: null,
            exercise: exerciseCache,
          },
        ],
      },
    ],
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('RoutineService (entrenador)', () => {
  it('listForTrainer devuelve las rutinas mapeadas al DTO', async () => {
    vi.mocked(routineRepository.findByTrainer).mockResolvedValue([routineEntity()] as never);

    const query = ListTrainerRoutinesQueryDto.fromQuery({ memberId: MEMBER_ID, active: 'true' });
    const result = await routineService.listForTrainer(TRAINER_ID, query);

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: ROUTINE_ID,
      memberId: MEMBER_ID,
      name: 'Fuerza',
      active: true,
      startDate: '2026-12-01',
    });
    expect(routineRepository.findByTrainer).toHaveBeenCalledWith({
      trainerId: TRAINER_ID,
      memberId: MEMBER_ID,
      active: true,
    });
  });

  it('getForTrainer lanza 404 si la rutina no pertenece al entrenador', async () => {
    vi.mocked(routineRepository.findOwnedByTrainer).mockResolvedValue(null);

    await expect(routineService.getForTrainer(TRAINER_ID, ROUTINE_ID)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('createForTrainer lanza 404 si el alumno no existe', async () => {
    vi.mocked(routineRepository.findMemberForAssignment).mockResolvedValue(null);

    const dto = CreateTrainerRoutineDto.fromBody({
      memberId: MEMBER_ID,
      name: 'Fuerza',
      days: [
        { title: 'Día 1', exercises: [{ exerciseExternalId: 'ex-001', sets: 3, reps: '12' }] },
      ],
    });

    await expect(routineService.createForTrainer(TRAINER_ID, dto)).rejects.toMatchObject({
      status: 404,
    });
    expect(routineRepository.createForTrainer).not.toHaveBeenCalled();
  });

  it('createForTrainer lanza 403 si el alumno pertenece a otro entrenador', async () => {
    vi.mocked(routineRepository.findMemberForAssignment).mockResolvedValue({
      userId: MEMBER_ID,
      trainerId: OTHER_TRAINER_ID,
    });

    const dto = CreateTrainerRoutineDto.fromBody({
      memberId: MEMBER_ID,
      name: 'Fuerza',
      days: [
        { title: 'Día 1', exercises: [{ exerciseExternalId: 'ex-001', sets: 3, reps: '12' }] },
      ],
    });

    await expect(routineService.createForTrainer(TRAINER_ID, dto)).rejects.toMatchObject({
      status: 403,
    });
    expect(exerciseService.getById).not.toHaveBeenCalled();
    expect(routineRepository.createForTrainer).not.toHaveBeenCalled();
  });

  it('createForTrainer asegura caché de ejercicios únicos y crea la rutina', async () => {
    vi.mocked(routineRepository.findMemberForAssignment).mockResolvedValue({
      userId: MEMBER_ID,
      trainerId: TRAINER_ID,
    });
    vi.mocked(exerciseService.getById).mockResolvedValue({} as never);
    vi.mocked(routineRepository.createForTrainer).mockResolvedValue(routineEntity() as never);

    const dto = CreateTrainerRoutineDto.fromBody({
      memberId: MEMBER_ID,
      name: 'Fuerza',
      days: [
        {
          title: 'Día 1',
          exercises: [
            { exerciseExternalId: 'ex-001', sets: 3, reps: '12' },
            { exerciseExternalId: 'ex-001', sets: 4, reps: '8' },
          ],
        },
        {
          title: 'Día 2',
          exercises: [{ exerciseExternalId: 'ex-002', sets: 3, reps: '10' }],
        },
      ],
    });

    const result = await routineService.createForTrainer(TRAINER_ID, dto);

    expect(result.id).toBe(ROUTINE_ID);
    expect(exerciseService.getById).toHaveBeenCalledTimes(2);
    expect(exerciseService.getById).toHaveBeenCalledWith('ex-001');
    expect(exerciseService.getById).toHaveBeenCalledWith('ex-002');
    expect(routineRepository.createForTrainer).toHaveBeenCalledTimes(1);
  });

  it('createForTrainer propaga 404 si un ejercicio no existe en ExerciseDB', async () => {
    vi.mocked(routineRepository.findMemberForAssignment).mockResolvedValue({
      userId: MEMBER_ID,
      trainerId: TRAINER_ID,
    });
    vi.mocked(exerciseService.getById).mockRejectedValue(
      HttpError.notFound('Ejercicio no encontrado'),
    );

    const dto = CreateTrainerRoutineDto.fromBody({
      memberId: MEMBER_ID,
      name: 'Fuerza',
      days: [
        { title: 'Día 1', exercises: [{ exerciseExternalId: 'no-existe', sets: 3, reps: '12' }] },
      ],
    });

    await expect(routineService.createForTrainer(TRAINER_ID, dto)).rejects.toMatchObject({
      status: 404,
    });
    expect(routineRepository.createForTrainer).not.toHaveBeenCalled();
  });

  it('updateForTrainer rechaza endDate anterior al startDate existente', async () => {
    vi.mocked(routineRepository.findOwnedByTrainer).mockResolvedValue(
      routineEntity({ startDate: new Date('2026-12-15T00:00:00.000Z') }) as never,
    );

    const dto = UpdateTrainerRoutineDto.fromBody({ endDate: '2026-12-01' });

    await expect(
      routineService.updateForTrainer(TRAINER_ID, ROUTINE_ID, dto),
    ).rejects.toMatchObject({ status: 400 });
    expect(routineRepository.updateForTrainer).not.toHaveBeenCalled();
  });

  it('updateForTrainer actualiza metadatos sin consultar ExerciseDB', async () => {
    vi.mocked(routineRepository.findOwnedByTrainer).mockResolvedValue(routineEntity() as never);
    vi.mocked(routineRepository.updateForTrainer).mockResolvedValue(
      routineEntity({ name: 'Fuerza v2', active: false }) as never,
    );

    const dto = UpdateTrainerRoutineDto.fromBody({ name: 'Fuerza v2', active: false });
    const updated = await routineService.updateForTrainer(TRAINER_ID, ROUTINE_ID, dto);

    expect(updated.name).toBe('Fuerza v2');
    expect(updated.active).toBe(false);
    expect(exerciseService.getById).not.toHaveBeenCalled();
  });

  it('deleteForTrainer lanza 404 si no es del entrenador y borra si le pertenece', async () => {
    vi.mocked(routineRepository.findOwnedByTrainer).mockResolvedValueOnce(null);
    await expect(routineService.deleteForTrainer(TRAINER_ID, ROUTINE_ID)).rejects.toMatchObject({
      status: 404,
    });
    expect(routineRepository.deleteById).not.toHaveBeenCalled();

    vi.mocked(routineRepository.findOwnedByTrainer).mockResolvedValueOnce(routineEntity() as never);
    vi.mocked(routineRepository.deleteById).mockResolvedValueOnce(undefined);
    await routineService.deleteForTrainer(TRAINER_ID, ROUTINE_ID);
    expect(routineRepository.deleteById).toHaveBeenCalledWith(ROUTINE_ID);
  });
});
